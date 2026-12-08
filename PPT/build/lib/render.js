// Renders parsed Slidev slides onto pptxgenjs slides, approximating the Slidev default theme
// plus the project's styles.css (highlighted bold/italic, yellow notes, coloured columns).
const { FONTS, countLines, naturalWidthPt } = require('./metrics')

// ---------- geometry & style constants ----------
const W = 10
const H = 5.625
const PX = 10 / 980 // inches per Slidev CSS pixel (Slidev canvas is 980px wide)
const PAD_X = 56 * PX
const PAD_Y = 40 * PX
const FOOT_H = 0.2

// Default style profile = the Slidev default theme + 7dt's styles.css. Each repo's ppt.config.js
// can override any of these (see configure()).
const DEFAULT_STYLE = {
  text: '181818',
  heading: { color: null, semibold: false }, // null = same as text
  h1Sub: true, // Slidev default theme greys the paragraph straight after an h1
  h3px: 24,
  listGap: 5, // px between list items
  subListGap: 2, // px between nested list items
  bullets: { chars: ['2022', '25E6', '25AA'], color: null },
  strong: { bg: '86EFAC', underline: 'dbl', underlineColor: null, scale: 1 },
  em: { bg: 'D8B4FE', color: null },
  emStrong: { bg: '5EEAD4' },
  note: { bg: 'FEF08A', color: null, font: 'serif', scale: 0.95, bar: null, radius: 15 },
  quote: { bg: 'F3F4F6', color: '374151', font: 'sans', scale: 1, bar: 'D1D5DB', radius: 4 },
  columns: { left: 'F3E8FF', right: 'DBEAFE', pad: 20, radius: 20 },
  table: { thBg: '7FB393', thColor: '181818', thBorder: '000000', cellBorder: '888888', cellPx: 14.4 },
  li: { stack: false, headPx: 24, subtitle: true },
  footer: { text: null, align: 'right', pt: 8 },
  lineNumbers: false,
}
let S = DEFAULT_STYLE

function deepMerge(a, b) {
  if (b === null) return null
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || Array.isArray(b)) return b === undefined ? a : b
  const out = { ...a }
  for (const k of Object.keys(b)) out[k] = deepMerge(a[k], b[k])
  return out
}

function configure(style = {}) {
  S = deepMerge(DEFAULT_STYLE, style)
  C.text = S.text
  if (S.table) { C.thBg = S.table.thBg }
  if (S.note) C.noteBg = S.note.bg
}

const C = {
  text: '181818',
  sub: '8C8C8C',
  white: 'FFFFFF',
  strongBg: '86EFAC',
  emBg: 'D8B4FE',
  emStrongBg: '5EEAD4',
  codeBg: 'EEEEEE',
  codeText: '374151',
  strongCodeBg: 'EEEEFF',
  noteBg: 'FEF08A',
  colLeft: 'F3E8FF',
  colRight: 'DBEAFE',
  thBg: '7FB393',
  link: '2563EB',
  markYellow: 'FDE047',
  markGreen: 'BBF7D0',
  footer: '9CA3AF',
  codeBlockBg: 'F5F5F5',
  liBorder: '9CA3AF',
  liGreen: '16A34A',
  liIndigo: '4F46E5',
  liSub: '4B5563',
}
const CARD_COLORS = { purple: 'C084FC', orange: 'FB923C', green: '4ADE80', red: 'F87171', blue: '60A5FA', yellow: 'FACC15', teal: '2DD4BF' }
const HEAD_PX = { 1: 36, 2: 30, 3: 24, 4: 20, 5: 16, 6: 14 }

const round1 = v => Math.round(v * 2) / 2
const sum = a => a.reduce((x, y) => x + y, 0)

// ---------- text paragraph model ----------
// para: { runs, px, font, bold, italic, color, align, bullet:{ordered,number,start}|null, level,
//         before(px), lh, click }

function headingPara(b, st, first) {
  let px = b.level === 3 ? S.h3px : HEAD_PX[b.level] || 16
  let bold = false
  if (b.level === 1 && st.bigH1) { px = st.h1px || 60; bold = st.boldH1 }
  const semi = S.heading.semibold && !bold
  return {
    runs: b.runs, px, font: semi ? 'semi' : 'sans', bold, color: st.dark || st.plainHeadings ? st.color : S.heading.color || st.color, align: b.align || st.align,
    before: first ? 0 : (b.level <= 2 ? 28 : 18), after: b.level === 1 ? 16 : 8, lh: 1.0, click: b.click,
    isHeading: true, level: b.level,
  }
}

function blocksToParas(blocks, st) {
  const paras = []
  let pendingSpace = 0
  let prev = null
  for (const b of blocks) {
    if (b.type === 'spacer') { pendingSpace += 24; continue }
    let ps = []
    if (b.type === 'heading') ps = [headingPara(b, st, !prev)]
    else if (b.type === 'para') {
      const afterH1 = S.h1Sub && prev && prev.isHeading && prev.level === 1 && !b.caption
      const fact = st.factP && prev && prev.isHeading && prev.level === 1
      ps = [{
        runs: b.runs, px: b.caption ? 12.8 : fact ? 24 : 16 * (st.bodyScale || 1), font: st.font || 'sans', bold: fact, color: b.caption ? '999999' : afterH1 ? (st.dark ? 'C8C8C8' : C.sub) : st.color,
        align: b.caption ? 'right' : st.align, before: afterH1 ? 8 : 16, after: 16, lh: 1.1, click: b.click,
      }]
    } else if (b.type === 'list') {
      b.items.forEach((it, idx) => {
        ps.push({
          runs: it.runs, px: 16 * (st.bodyScale || 1), font: st.font || 'sans', color: st.color, align: 'left',
          bullet: it.bullet ? { ordered: it.ordered, number: it.number } : null, level: it.level,
          before: idx === 0 ? 16 : it.level > 0 ? S.subListGap : S.listGap, after: idx === b.items.length - 1 ? 16 : 0, lh: 1.1, click: it.click,
        })
      })
    }
    for (const p of ps) {
      if (prev) p.before = Math.max(p.before, prev.after || 0)
      if (pendingSpace) { p.before += pendingSpace; pendingSpace = 0 }
      if (!prev) p.before = 0
      paras.push(p)
      prev = p
    }
  }
  return paras
}

// ---------- items: text groups and other visual units ----------

const TEXTISH = new Set(['heading', 'para', 'list', 'spacer'])

function buildItems(blocks, st, { extractTitle = true } = {}) {
  const items = []
  let buf = []
  const flush = () => {
    if (buf.length && buf.some(b => b.type !== 'spacer')) items.push({ kind: 'text', paras: blocksToParas(buf, st), st })
    else if (buf.length && items.length) items.push({ kind: 'gap', px: 24 * buf.length })
    buf = []
  }
  let titleDone = !extractTitle
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]
    if (!titleDone && b.type === 'heading' && b.level <= 2 && !items.length && !buf.length) {
      titleDone = true
      items.push({ kind: 'text', paras: blocksToParas([b], st), st, isTitle: true })
      continue
    }
    if (b.type !== 'spacer') titleDone = true
    if (TEXTISH.has(b.type)) { buf.push(b); continue }
    flush()
    if (b.type === 'image' && b.float === 'left') {
      const row = { kind: 'imagerow', align: 'left', images: [b] }
      while (blocks[i + 1] && blocks[i + 1].type === 'image' && blocks[i + 1].float === 'left') row.images.push(blocks[++i])
      items.push(row)
    } else if (b.type === 'image') items.push({ kind: 'image', block: b, click: b.click, align: /auto/.test(b.margin || '') ? 'center' : null })
    else if (b.type === 'imagerow') items.push({ kind: 'imagerow', align: b.align, images: b.images, click: b.click })
    else if (b.type === 'note' || b.type === 'quote') {
      const ns = b.type === 'quote' ? S.quote : S.note
      items.push({ kind: 'note', ns, paras: blocksToParas(b.children, { ...st, font: ns.font, bodyScale: ns.scale, align: 'left', color: ns.color || st.color, plainHeadings: true }), click: b.click })
    }
    else items.push({ kind: b.type, block: b, click: b.click })
  }
  flush()
  return items
}

// ---------- measurement ----------

function fontPt(px, k) { return round1(px * k * 72) }
function indentPt(p, k) {
  return Math.max(12, fontPt(p.px, k) * 1.3)
}

function runsForMeasure(p, k) {
  const size = fontPt(p.px, k)
  return p.runs.map(r => r.br ? r : ({ text: r.text, size: r.code ? round1(size * 0.9) : r.b && !p.isHeading ? round1(size * S.strong.scale) : size, font: r.code ? 'mono' : p.font, bold: p.bold || r.b || p.font === 'semi', italic: r.i }))
}

function measureParas(paras, widthIn, k) {
  let h = 0
  let nat = 0
  paras.forEach((p, i) => {
    const size = fontPt(p.px, k)
    const ind = p.bullet ? indentPt(p, k) * (p.level + 1) : 0
    const runs = runsForMeasure(p, k)
    // 3% safety: PowerPoint's wrap points differ slightly from canvas measurements
    const lines = countLines(runs.length ? runs : [{ text: ' ', size, font: p.font }], widthIn * 72 * 0.97 - ind - 2)
    // a line is as tall as its largest run (e.g. enlarged bold text)
    const maxSize = Math.max(size, ...runs.filter(r => !r.br).map(r => r.size))
    const lineH = maxSize * FONTS[p.font].lineFactor * p.lh
    h += (i ? round1(p.before * k * 72) : 0) + lines * lineH
    // consistent with the wrap test above, so a box shrink-wrapped to this width never wraps more
    nat = Math.max(nat, (naturalWidthPt(runs) + ind + 2) / 0.97 + 2)
  })
  return { h: h / 72 * 1.02, natW: nat / 72 }
}

// Returns { h, natW } for an item laid out at width w (inches), with k = inches per px
function measure(item, w, k, A) {
  switch (item.kind) {
    case 'text': return measureParas(item.paras, w, k)
    case 'gap': return { h: item.px * k, natW: 0 }
    case 'note': {
      const padX = 20 * k
      const padY = 8 * k
      const bar = item.ns.bar ? 4 * k : 0
      const m = measureParas(item.paras, w - 2 * padX - bar, k)
      return { h: m.h + 2 * padY, natW: m.natW + 2 * padX + bar, padX, padY, bar }
    }
    case 'code': {
      const size = fontPt(12, k)
      const lines = item.block.code.split('\n')
      const padX = 16 * k
      const padY = 10 * k
      const ln = S.lineNumbers ? ' '.repeat(String(lines.length).length + 2) : ''
      const longest = Math.max(...lines.map(l => naturalWidthPt([{ text: ln + l.replace(/\t/g, '    '), size, font: 'mono' }])))
      const wraps = sum(lines.map(l => countLines([{ text: ln + (l || ' '), size, font: 'mono' }], (w - 2 * padX) * 72 * 0.97)))
      return { h: wraps * size * FONTS.mono.lineFactor * 1.15 / 72 + 2 * padY + 0.02, natW: Math.min(w, longest / 72 + 2 * padX + 0.05), padX, padY, size }
    }
    case 'image': {
      const a = A.images.get(item.block.src)
      if (!a) return { h: 0, natW: 0 }
      const b = item.block
      let iw = (b.width || b.clsWidth || (b.height ? b.height * a.w / a.h : a.w)) * k
      if (iw > w) iw = w
      return { h: iw * a.h / a.w, natW: iw, iw, flex: !!b.height, aspect: a.w / a.h }
    }
    case 'imagerow': {
      const gap = 10 * k
      const dims = item.images.map(b => {
        const a = A.images.get(b.src)
        if (!a) return { w: 0, h: 0 }
        const iw = (b.width || a.w) * k
        return { w: iw, h: iw * a.h / a.w }
      })
      let tw = sum(dims.map(d => d.w)) + gap * (dims.length - 1)
      const shrink = tw > w ? w / tw : 1
      return { h: Math.max(...dims.map(d => d.h)) * shrink, natW: tw * shrink, dims: dims.map(d => ({ w: d.w * shrink, h: d.h * shrink })), gap: gap * shrink }
    }
    case 'mermaid': {
      const a = A.mermaid.get(item.block.code)
      if (!a) return { h: 0, natW: 0 }
      const s = item.block.scale || 1
      let iw = a.w * k * s
      let ih = a.h * k * s
      if (iw > w) { ih *= w / iw; iw = w }
      return { h: ih, natW: iw, iw, flex: true, grow: true, maxW: w, aspect: a.w / a.h }
    }
    case 'html': {
      const a = A.html.get(item.block.width + item.block.html)
      if (!a) return { h: 0, natW: 0 }
      let iw = a.w * k
      if (iw > w) iw = w
      return { h: iw * a.h / a.w, natW: iw, iw, flex: true, aspect: a.w / a.h }
    }
    case 'table': return measureTable(item.block, w, k)
    case 'grid': return measureGrid(item.block, w, k, A)
    case 'youtube': {
      let iw = item.block.width * k
      let ih = item.block.height * k
      if (iw > w) { ih *= w / iw; iw = w }
      return { h: ih, natW: iw, iw, flex: true, aspect: iw / ih }
    }
    case 'video': {
      const iw = Math.min(w, 640 * k)
      return { h: iw * 9 / 16, natW: iw, iw, flex: true, aspect: 16 / 9 }
    }
    case 'floatgroup': {
      const gap = 20 * k
      const imgs = item.images.map(b => {
        const a = A.images.get(b.src)
        const iw = Math.min((b.width || (a ? a.w : 200)) * k, w * 0.45)
        return { iw, ih: a ? iw * a.h / a.w : 0 }
      })
      const colW = Math.max(...imgs.map(i => i.iw))
      const imgH = sum(imgs.map(i => i.ih)) + gap * (imgs.length - 1)
      const leftW = w - colW - gap
      const left = stackMeasure(item.items, leftW, k, A)
      return { h: Math.max(left.h, imgH), natW: w, colW, leftW, imgs, gap }
    }
  }
  return { h: 0, natW: 0 }
}

function cellParas(runs, px, align, header) {
  return [{ runs, px, font: 'sans', bold: header, color: C.text, align, before: 0, lh: 1.0 }]
}

function measureTable(t, w, k) {
  const cols = Math.max(t.header.length, ...t.rows.map(r => r.length))
  const px = t.style.cellAlign ? 12.8 : S.table.cellPx
  const size = fontPt(px, k)
  const padX = 6 / 72
  const padY = 3 / 72
  const nat = new Array(cols).fill(0)
  const hasHeader = t.header.length > 0 // raw HTML tables may have no <th> row
  const all = hasHeader ? [t.header, ...t.rows] : t.rows
  for (const row of all) row.forEach((cell, c) => {
    nat[c] = Math.max(nat[c], naturalWidthPt(cell.map(r => ({ text: r.text || '', size, font: r.code ? 'mono' : 'sans', bold: r.b }))) / 72 + 2 * padX + 0.05)
  })
  const totalNat = sum(nat)
  let colW
  if (totalNat <= w) colW = nat.map(n => n)
  else {
    // shrink wide columns first: give each column at least an equal share or its natural width
    const fair = w / cols
    const small = nat.filter(n => n <= fair)
    const rest = w - sum(small)
    const bigTotal = sum(nat.filter(n => n > fair))
    colW = nat.map(n => (n <= fair ? n : rest * n / bigTotal))
  }
  const rowH = all.map((row, ri) => {
    const hs = row.map((cell, c) => {
      const m = measureParas(cellParas(cell, px, 'left', hasHeader && ri === 0), colW[c] - 2 * padX, k)
      return m.h + 2 * padY
    })
    return Math.max(0.2, ...hs)
  })
  return { h: sum(rowH), natW: sum(colW), colW, rowH, px, padX, padY }
}

function measureGrid(g, w, k, A) {
  const cols = 3
  const gap = 16 * k
  const cw = (w - gap * (cols - 1)) / cols
  const pad = 14 * k
  const cards = g.cards.map(card => {
    const a = card.image && A.images.get(card.image.src)
    const iw = Math.min((card.image && card.image.width || 100) * k, cw - 2 * pad)
    const ih = a ? iw * a.h / a.w : 0
    const paras = cardParas(card)
    const m = measureParas(paras, cw - 2 * pad, k)
    return { iw, ih, paras, textH: m.h, h: pad * 2 + ih + 6 * k + m.h }
  })
  const rows = []
  for (let i = 0; i < cards.length; i += cols) rows.push(cards.slice(i, i + cols))
  const rowH = rows.map(r => Math.max(...r.map(c => c.h)))
  return { h: sum(rowH) + gap * (rows.length - 1), natW: w, cw, gap, pad, cards, rows, rowH }
}

function cardParas(card) {
  return [
    { runs: [{ text: card.title }], px: 20, font: 'sans', color: C.text, align: 'center', before: 0, after: 8, lh: 1.0 },
    { runs: [{ text: card.text }], px: 16, font: 'sans', color: C.text, align: 'center', before: 8, lh: 1.1 },
  ]
}

const GAP_PX = 14
function itemGap(prev, item, k) {
  if (!prev) return 0
  if (prev.kind === 'gap' || item.kind === 'gap') return 0
  if (prev.isTitle) return 16 * k
  return GAP_PX * k
}

function stackMeasure(items, w, k, A) {
  let h = 0
  let natW = 0
  const ms = []
  items.forEach((it, i) => {
    const m = measure(it, w, k, A)
    ms.push(m)
    h += m.h + itemGap(items[i - 1], it, k)
    natW = Math.max(natW, m.natW)
  })
  return { h, natW, ms }
}

// ---------- drawing ----------

class SlideCtx {
  constructor(slide, deck) {
    this.slide = slide
    this.deck = deck
    this.n = 0
    this.clicks = [] // {step, name, paras?:[i,j]}
    this.titleName = null
  }
  name(prefix) { return `${prefix} ${++this.n}` }
}

function runOptions(r, p, base, onDark) {
  const o = { ...base }
  if (r.b) o.bold = true
  if (r.i) o.italic = true
  let bg = null
  if (r.b && r.i) bg = S.emStrong.bg
  else if (r.b && !p.isHeading) {
    bg = S.strong.bg
    if (S.strong.underline) o.underline = { style: S.strong.underline, ...(S.strong.underlineColor ? { color: S.strong.underlineColor } : {}) }
    if (S.strong.scale !== 1) o.fontSize = round1(base.fontSize * S.strong.scale)
  } else if (r.i && !r.math) {
    bg = S.em.bg
    if (S.em.color && !onDark) o.color = S.em.color
  }
  if (r.code) {
    o.fontFace = FONTS.mono.face
    o.fontSize = round1(base.fontSize * 0.9)
    bg = r.b ? C.strongCodeBg : C.codeBg
    o.color = r.b ? '555555' : C.codeText
    delete o.underline
  }
  if (r.mark === 'yellow' || r.mark === 'highlight') bg = C.markYellow
  if (r.mark === 'green' || r.mark === 'circle') { bg = C.markGreen; o.bold = true }
  if (bg) {
    o.highlight = bg
    if (onDark && !r.code) o.color = C.text
  }
  if (r.link) {
    o.hyperlink = { url: r.link }
    o.color = onDark ? 'BFDBFE' : C.link
  }
  return o
}

function parasToRuns(paras, k, onDark) {
  const out = []
  paras.forEach((p, pi) => {
    const size = fontPt(p.px, k)
    const base = {
      fontFace: FONTS[p.font].face,
      fontSize: size,
      color: p.color,
      bold: !!p.bold,
      italic: !!p.italic,
      align: p.align || 'left',
      paraSpaceBefore: pi ? Math.round(p.before * k * 72) : 0,
      lineSpacingMultiple: p.lh,
    }
    if (p.bullet) {
      const indent = Math.round(indentPt(p, k))
      base.bullet = p.bullet.ordered
        ? { type: 'number', style: 'arabicPeriod', startAt: p.bullet.number || 1, indent } // explicit numbers survive interruptions
        : { code: S.bullets.chars[p.level % S.bullets.chars.length], indent }
      if (p.level) base.indentLevel = p.level
    } else if (p.level != null) {
      base.bullet = false
    }
    let runs = p.runs.length ? p.runs : [{ text: '' }]
    const pr = []
    let soft = false
    for (const r of runs) {
      if (r.br) { soft = true; continue }
      const o = runOptions(r, p, base, onDark)
      if (soft && pr.length) o.softBreakBefore = true
      soft = false
      pr.push({ text: r.text, options: o })
    }
    if (!pr.length) pr.push({ text: '', options: { ...base } })
    if (pi < paras.length - 1) pr[pr.length - 1].options.breakLine = true
    out.push(...pr)
  })
  return out
}

function drawText(ctx, item, x, y, w, h, k, extra = {}) {
  const name = ctx.name(item.isTitle ? 'Title' : 'Text')
  if (item.isTitle) ctx.titleName = name
  ctx.slide.addText(parasToRuns(item.paras, k, ctx.onDark), {
    x, y, w, h, margin: 0, valign: 'top', isTextBox: true, fit: 'none', wrap: true, objectName: name, ...extra,
  })
  item.paras.forEach((p, i) => { if (p.click) ctx.clicks.push({ step: p.click, name, para: i }) })
  return name
}

function addClick(ctx, item, name) {
  if (item.click) ctx.clicks.push({ step: item.click, name })
}

// Draw a single item at (x, y) with available width w and measured m
function drawItem(ctx, item, m, x, y, w, k, align) {
  const A = ctx.deck.assets
  const ax = iw => (align === 'center' || item.align === 'center') && item.align !== 'left' ? x + (w - iw) / 2 : x
  switch (item.kind) {
    case 'text':
      drawText(ctx, item, x, y, w, m.h + 0.05, k)
      break
    case 'note': {
      const name = ctx.name(item.ns === S.quote ? 'Quote' : 'Note')
      const r = item.ns.radius * k
      ctx.slide.addText(parasToRuns(item.paras, k, false), {
        x: x + m.bar, y, w: w - m.bar, h: m.h, shape: r ? ctx.deck.pres.ShapeType.roundRect : ctx.deck.pres.ShapeType.rect, rectRadius: Math.min(r, m.h / 2),
        fill: { color: item.ns.bg }, margin: [m.padX * 72, m.padX * 72, m.padY * 72, m.padY * 72], valign: 'middle', fit: 'none', objectName: name,
      })
      if (m.bar) ctx.slide.addShape(ctx.deck.pres.ShapeType.rect, { x, y, w: m.bar, h: m.h, fill: { color: item.ns.bar }, line: { type: 'none' }, objectName: ctx.name('Border') })
      addClick(ctx, item, name)
      break
    }
    case 'code': {
      const name = ctx.name('Code')
      ctx.slide.addText(codeRuns(item.block, m.size, ctx.deck.highlight), {
        x, y, w, h: m.h, shape: ctx.deck.pres.ShapeType.roundRect, rectRadius: 6 * k,
        fill: { color: C.codeBlockBg }, margin: [m.padX * 72, m.padX * 72, m.padY * 72, m.padY * 72], valign: 'top', fit: 'none', objectName: name,
      })
      addClick(ctx, item, name)
      break
    }
    case 'image': {
      const a = A.images.get(item.block.src)
      if (!a) break
      const name = ctx.name('Picture')
      ctx.slide.addImage({ path: a.path, x: ax(m.iw), y, w: m.iw, h: m.h, altText: item.block.alt || '', objectName: name })
      addClick(ctx, item, name)
      break
    }
    case 'imagerow': {
      let cx = item.align === 'center' ? x + (w - m.natW) / 2 : x
      item.images.forEach((b, i) => {
        const a = A.images.get(b.src)
        const d = m.dims[i]
        if (a) {
          const name = ctx.name('Picture')
          ctx.slide.addImage({ path: a.path, x: cx, y, w: d.w, h: d.h, altText: b.alt || '', objectName: name })
          addClick(ctx, item, name)
        }
        cx += d.w + m.gap
      })
      break
    }
    case 'mermaid': {
      const a = A.mermaid.get(item.block.code)
      if (!a) break
      const name = ctx.name('Diagram')
      ctx.slide.addImage({ path: a.path, x: x + (w - m.iw) / 2, y, w: m.iw, h: m.h, altText: 'Diagram: ' + item.block.code.trim().split('\n')[0], objectName: name })
      addClick(ctx, item, name)
      break
    }
    case 'html': {
      const a = A.html.get(item.block.width + item.block.html)
      if (!a) break
      const name = ctx.name('Mock-up')
      ctx.slide.addImage({ path: a.path, x, y, w: m.iw, h: m.h, altText: item.block.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), objectName: name })
      addClick(ctx, item, name)
      break
    }
    case 'table': drawTable(ctx, item, m, ax(m.natW), y, k); break
    case 'grid': drawGrid(ctx, item, m, x, y, w, k); break
    case 'youtube': {
      ctx.slide.addMedia({
        type: 'online', link: `https://www.youtube.com/embed/${item.block.id}`,
        x: x + (w - m.iw) / 2, y, w: m.iw, h: m.h, cover: A.posters.get(item.block.id), objectName: ctx.name('YouTube video'),
      })
      break
    }
    case 'video': {
      const v = A.videos.get(item.block.src)
      if (!v) break
      ctx.slide.addMedia({ type: 'video', path: v.path, cover: v.poster, x: x + (w - m.iw) / 2, y, w: m.iw, h: m.h, objectName: ctx.name('Video') })
      break
    }
    case 'floatgroup': {
      drawStack(ctx, item.items, x, y, m.leftW, m.h, k, { valign: 'top', align: 'left' })
      let iy = y
      const ix = x + m.leftW + m.gap
      item.images.forEach((b, i) => {
        const a = A.images.get(b.src)
        if (!a) return
        const name = ctx.name('Picture')
        const d = m.imgs[i]
        ctx.slide.addImage({ path: a.path, x: ix + (m.colW - d.iw), y: iy, w: d.iw, h: d.ih, altText: b.alt || '', objectName: name })
        if (b.click) ctx.clicks.push({ step: b.click, name })
        iy += d.ih + m.gap
      })
      break
    }
  }
}

function codeRuns(block, size, highlight) {
  const lines = highlight(block.code, block.lang)
  const out = []
  const digits = String(lines.length).length
  lines.forEach((tokens, li) => {
    if (!tokens.length) tokens = [{ content: '', color: C.text }]
    if (S.lineNumbers) tokens = [{ content: String(li + 1).padStart(digits) + '  ', color: '#A0A0A0' }, ...tokens]
    tokens.forEach((t, ti) => {
      const o = { fontFace: FONTS.mono.face, fontSize: size, color: (t.color || '#393A34').replace('#', '').slice(0, 6), lineSpacingMultiple: 1.15, align: 'left' }
      if (t.fontStyle & 1) o.italic = true
      if (t.fontStyle & 2) o.bold = true
      if (ti === tokens.length - 1 && li < lines.length - 1) o.breakLine = true
      out.push({ text: t.content.replace(/\t/g, '    '), options: o })
    })
  })
  return out
}

function drawTable(ctx, item, m, x, y, k) {
  const t = item.block
  const size = fontPt(m.px, k)
  const headerBg = t.style.headerBg || C.thBg
  const cellAlign = t.style.cellAlign || 'left'
  const cell = (runs, header) => ({
    text: runs.length ? runs.map(r => ({ text: r.text || '', options: runOptions(r, { isHeading: header }, { fontFace: FONTS.sans.face, fontSize: size, color: header && !t.style.headerBg ? S.table.thColor : C.text, bold: header }, false) })) : '',
    options: {
      fill: header ? { color: headerBg } : undefined,
      align: header ? 'center' : cellAlign,
      valign: 'middle',
      border: { type: 'solid', pt: header ? 1 : 0.75, color: header ? S.table.thBorder : S.table.cellBorder },
      margin: [m.padY * 72, m.padX * 72, m.padY * 72, m.padX * 72],
    },
  })
  const rows = [...(t.header.length ? [t.header.map(c => cell(c, true))] : []), ...t.rows.map(r => r.map(c => cell(c, false)))]
  const cols = m.colW.length
  for (const r of rows) while (r.length < cols) r.push({ text: '', options: {} })
  const name = ctx.name('Table')
  ctx.slide.addTable(rows, { x, y, w: m.natW, colW: m.colW, rowH: m.rowH, fontFace: FONTS.sans.face, fontSize: size, objectName: name })
  addClick(ctx, item, name)
}

function drawGrid(ctx, item, m, x, y, w, k) {
  const A = ctx.deck.assets
  let ry = y
  m.rows.forEach((row, ri) => {
    const rowW = row.length * m.cw + (row.length - 1) * m.gap
    let cx = x + (w - rowW) / 2
    row.forEach((c, ci) => {
      const card = item.block.cards[ri * 3 + ci]
      const ch = m.rowH[ri]
      ctx.slide.addShape(ctx.deck.pres.ShapeType.roundRect, {
        x: cx, y: ry, w: m.cw, h: ch, rectRadius: 8 * k, fill: { color: CARD_COLORS[card.color] || 'DDDDDD' },
        line: { type: 'none' }, shadow: { type: 'outer', blur: 4, offset: 2, angle: 90, color: '000000', opacity: 0.2 },
        objectName: ctx.name('Card'),
      })
      const a = card.image && A.images.get(card.image.src)
      if (a) ctx.slide.addImage({ path: a.path, x: cx + (m.cw - c.iw) / 2, y: ry + m.pad, w: c.iw, h: c.ih, altText: card.image.alt, objectName: ctx.name('Picture') })
      drawText(ctx, { paras: c.paras }, cx + m.pad, ry + m.pad + c.ih + 6 * k, m.cw - 2 * m.pad, c.textH + 0.05, k)
      cx += m.cw + m.gap
    })
    ry += m.rowH[ri] + m.gap
  })
}

// Lay out items vertically inside a box. opts: valign top|center, align left|center, shrink (centre a
// shrink-wrapped column like Slidev's `center` layout)
function drawStack(ctx, items, x, y, w, h, k, opts) {
  const A = ctx.deck.assets
  const st = stackMeasure(items, w, k, A)
  // flexible items (diagrams, videos) shrink to fit the remaining height
  if (st.h > h) {
    const flex = st.ms.map((m, i) => (m.flex ? i : -1)).filter(i => i >= 0)
    if (flex.length) {
      const fixed = st.h - sum(flex.map(i => st.ms[i].h))
      const avail = Math.max(0.6, h - fixed)
      const per = avail / flex.length
      for (const i of flex) {
        const m = st.ms[i]
        if (m.h > per) { m.h = per; m.iw = per * m.aspect }
      }
      st.h = sum(st.ms.map(m => m.h)) + sum(items.map((it, i) => itemGap(items[i - 1], it, k)))
      st.natW = Math.max(...st.ms.map(m => m.natW))
    }
  }
  // diagrams grow into spare vertical space (up to 2.5x their natural size)
  const growers = st.ms.filter(m => m.grow)
  if (growers.length && st.h < h) {
    const spare = (h - st.h) / growers.length
    for (const m of growers) {
      const nh = Math.min(m.h + spare, m.maxW / m.aspect, m.h * 2.5)
      st.h += nh - m.h
      m.h = nh
      m.iw = nh * m.aspect
      m.natW = Math.max(m.natW, m.iw)
    }
    st.natW = Math.max(...st.ms.map(m => m.natW))
  }
  let cw = w
  let cx = x
  if (opts.shrink) {
    cw = Math.min(w, Math.max(st.natW, ...st.ms.filter(m => m.iw).map(m => m.iw)))
    cx = x + (w - cw) / 2
  }
  let cy = opts.valign === 'center' ? y + Math.max(0, (h - st.h) / 2) : y
  items.forEach((it, i) => {
    cy += itemGap(items[i - 1], it, k)
    drawItem(ctx, it, st.ms[i], cx, cy, cw, k, opts.align)
    cy += st.ms[i].h
  })
  return st
}

// ---------- layouts ----------

function slideStyle(ps, layout) {
  const cls = String(ps.fm.class || '')
  const center = /text-center/.test(cls) || ['statement', 'section', 'fact'].includes(layout)
  return {
    color: C.text,
    align: center && !/text-left/.test(cls) ? 'center' : 'left',
    bigH1: ['cover', 'intro', 'statement', 'section', 'fact'].includes(layout),
    boldH1: layout === 'statement' || layout === 'fact',
    h1px: layout === 'fact' ? 96 : 60,
    factP: layout === 'fact',
  }
}

// Move float:right images out of the flow into a side column next to the content
function applyFloats(items) {
  const fl = []
  const rest = items.filter(it => {
    if (it.kind === 'image' && it.block.float === 'right') { fl.push(it.block); return false }
    return true
  })
  if (!fl.length) return items
  const ti = rest.findIndex(it => it.isTitle)
  const head = ti >= 0 ? rest.slice(0, ti + 1) : []
  const body = ti >= 0 ? rest.slice(ti + 1) : rest
  return [...head, { kind: 'floatgroup', items: body, images: fl }]
}

// Find the largest zoom factor (<= requested) at which `fits(k)` is true
function fitScale(zoom, fits) {
  let f = 1
  for (let i = 0; i < 20; i++) {
    const k = PX * zoom * f
    if (fits(k)) return k
    f *= 0.94
  }
  return PX * zoom * f
}

function renderSlide(deck, ps, sectionTitle) {
  const { pres, assets } = deck
  const layout = ps.layout
  const slide = pres.addSlide({ masterName: 'Slidev', sectionTitle })
  const ctx = new SlideCtx(slide, deck)
  const zoom = +ps.fm.zoom || 1
  const st = slideStyle(ps, layout)
  const region = { x: PAD_X, y: PAD_Y, w: W - 2 * PAD_X, h: H - 2 * PAD_Y }
  const slots = ps.slots

  if (layout === 'cover') {
    drawBackground(ctx, deck.coverImage(ps.fm.background))
    ctx.onDark = true
    st.color = C.white
    st.dark = true
    const items = buildItems(slots.default || [], st)
    const k = fitScale(zoom, k => stackMeasure(items, region.w, k, assets).h <= region.h)
    drawStack(ctx, items, region.x, region.y, region.w, region.h, k, { valign: 'center', align: st.align })
  } else if (layout === 'image') {
    // `image` layout: full-bleed picture (not dimmed) with any content on top
    const a = assets.images.get(ps.fm.image)
    if (a) drawCoverImage(ctx, a, 0, 0, W, H, 'Picture', ps.fm.backgroundSize)
    const items = buildItems(slots.default || [], st)
    const k = fitScale(zoom, k => stackMeasure(items, region.w, k, assets).h <= region.h)
    drawStack(ctx, items, region.x, region.y, region.w, region.h, k, { valign: 'top', align: st.align })
  } else if (layout === 'two-cols' || layout === 'two-cols-header') {
    const header = buildItems(layout === 'two-cols' ? [] : (slots.default || []), st)
    const leftItems = buildItems(layout === 'two-cols' ? [...(slots.default || []), ...(slots.left || [])] : (slots.left || []), { ...st, align: 'left' }, { extractTitle: layout === 'two-cols' })
    const rightItems = buildItems(slots.right || [], { ...st, align: 'left' }, { extractTitle: false })
    const cols = S.columns || { pad: 10 }
    const gapX = 20 * PX
    const colW = (region.w - gapX) / 2
    const measureAll = k => {
      const pad = cols.pad * k
      const hh = header.length ? stackMeasure(header, region.w, k, assets).h : 0
      const lh = stackMeasure(leftItems, colW - 2 * pad, k, assets).h + 2 * pad
      const rh = stackMeasure(rightItems, colW - 2 * pad, k, assets).h + 2 * pad
      return { hh, ch: Math.max(lh, rh), pad }
    }
    const k = fitScale(zoom, k => { const m = measureAll(k); return m.hh + (m.hh ? 12 * k : 0) + m.ch <= region.h })
    const m = measureAll(k)
    let y = region.y
    if (header.length) {
      // two-cols-header uses two equal grid rows; the header row grows if needed
      const total = region.h
      const headerRow = Math.max(m.hh, Math.min((total - 12 * k) / 2, total - m.ch - 12 * k))
      drawStack(ctx, header, region.x, y, region.w, headerRow, k, { valign: 'top', align: st.align })
      y += headerRow + 12 * k
    }
    const colH = Math.max(m.ch, Math.min(region.y + region.h - y, m.ch + 0.6))
    ;[[leftItems, region.x, cols.left, 'Left column'], [rightItems, region.x + colW + gapX, cols.right, 'Right column']].forEach(([items, x, color, label]) => {
      if (!items.length) return
      if (color) slide.addShape(pres.ShapeType.roundRect, { x, y, w: colW, h: colH, rectRadius: (cols.radius || 0) * k, fill: { color }, line: { type: 'none' }, objectName: ctx.name(label) })
      drawStack(ctx, items, x + m.pad, y + m.pad, colW - 2 * m.pad, colH - 2 * m.pad, k, { valign: 'top', align: 'left' })
    })
  } else if (layout === 'li') {
    renderLi(ctx, slots, region, zoom)
  } else if (layout === 'image-right' || layout === 'image-left') {
    const a = assets.images.get(ps.fm.image)
    const half = W / 2
    const imgLeft = layout === 'image-left'
    if (a) drawCoverImage(ctx, a, imgLeft ? 0 : half, 0, half, H, 'Picture', ps.fm.backgroundSize)
    const items = buildItems(slots.default || [], st)
    const r = { ...region, x: imgLeft ? half + PAD_X : PAD_X, w: half - 2 * PAD_X }
    const k = fitScale(zoom, k => stackMeasure(items, r.w, k, assets).h <= r.h)
    drawStack(ctx, items, r.x, r.y, r.w, r.h, k, { valign: 'top', align: 'left' })
  } else {
    // center, default, statement, section, quote, fact, ...
    let items = applyFloats(buildItems(slots.default || [], st))
    const centered = ['center', 'statement', 'section', 'quote', 'fact', 'intro'].includes(layout)
    const k = fitScale(zoom, k => stackMeasure(items, region.w, k, assets).h <= region.h)
    drawStack(ctx, items, region.x, region.y, region.w, region.h, k, {
      valign: centered ? 'center' : 'top',
      align: st.align,
      shrink: layout === 'center',
    })
  }

  if (ps.note) slide.addNotes(ps.note)
  return { clicks: ctx.clicks, titleName: ctx.titleName, transition: ps.fm.transition }
}

function renderLi(ctx, slots, region, zoom) {
  const { pres, assets } = ctx.deck
  const st = { color: C.text, align: 'left' }
  const li = buildItems(slots.li || [], st, { extractTitle: false })
  const sc = buildItems(slots.sc || [], st, { extractTitle: false })
  const gap = 16 * PX
  const stack = S.li.stack // game-slides: the two boxes are stacked vertically
  const colW = stack ? region.w : (region.w - gap) / 2
  const head = (text, color) => ({ kind: 'text', paras: [{ runs: [{ text }], px: S.li.headPx, font: 'sans', color, before: 0, after: 8, lh: 1.0, isHeading: true }] })
  const sub = { kind: 'text', paras: [{ runs: [{ text: 'By the end of this lesson, students will be able to:' }], px: 12, font: 'sans', color: C.liSub, italic: true, before: 0, lh: 1.0 }] }
  const L = [head('Learning Intentions', C.liGreen), ...li]
  const R = [head('Success Criteria', C.liIndigo), ...(S.li.subtitle ? [sub] : []), ...sc]
  const measureCol = (items, k) => stackMeasure(items, colW - 32 * k, k, assets).h + 32 * k
  const total = k => stack ? measureCol(L, k) + measureCol(R, k) + 24 * k : Math.max(measureCol(L, k), measureCol(R, k))
  const k = fitScale(zoom, k => total(k) <= region.h)
  const boxes = stack
    ? [[L, region.x, measureCol(L, k)], [R, region.x, measureCol(R, k)]]
    : [[L, region.x, total(k)], [R, region.x + colW + gap, total(k)]]
  let y = region.y + (region.h - total(k)) / 2
  boxes.forEach(([items, x, h], i) => {
    const label = i ? 'Success Criteria box' : 'Learning Intentions box'
    const by = stack ? y : region.y + (region.h - h) / 2
    ctx.slide.addShape(pres.ShapeType.roundRect, { x, y: by, w: colW, h, rectRadius: 8 * k, fill: { color: C.white }, line: { color: C.liBorder, width: 1 }, objectName: ctx.name(label) })
    drawStack(ctx, items, x + 16 * k, by + 16 * k, colW - 32 * k, h - 32 * k, k, { valign: 'top', align: 'left' })
    y += h + 24 * k
  })
}

// Image filling a box like CSS background-size: cover (cropped) or contain (letterboxed)
function drawCoverImage(ctx, a, x, y, w, h, label, size = 'cover') {
  const r = a.w / a.h
  if (size === 'contain') {
    const cw = Math.min(w, h * r)
    const ch = cw / r
    ctx.slide.addImage({ path: a.path, x: x + (w - cw) / 2, y: y + (h - ch) / 2, w: cw, h: ch, altText: '', objectName: ctx.name(label) })
    return
  }
  let iw = w
  let ih = w / r
  if (ih < h) { ih = h; iw = h * r }
  ctx.slide.addImage({
    path: a.path, x, y, w: iw, h: ih,
    sizing: { type: 'crop', x: (iw - w) / 2, y: (ih - h) / 2, w, h },
    altText: '', objectName: ctx.name(label),
  })
}

function drawBackground(ctx, a) {
  if (a) drawCoverImage(ctx, a, 0, 0, W, H, 'Background')
  // Slidev dims cover backgrounds with a dark gradient overlay (#0005 → #0008)
  ctx.slide.addShape(ctx.deck.pres.ShapeType.rect, { x: 0, y: 0, w: W, h: H, fill: { color: '000000', transparency: 55 }, line: { type: 'none' }, objectName: ctx.name('Background overlay') })
  // the overlay hides the layout's footer, so repeat it on top
  if (S.footer && S.footer.text) ctx.slide.addText(S.footer.text, { ...footerOpts(), isTextBox: true, objectName: ctx.name('Footer') })
}

// Deck title slide: cover with the deck name and a table of contents of its sections
function renderDeckCover(deck, { title, subtitle, toc, background, sectionTitle }) {
  const { pres } = deck
  const slide = pres.addSlide({ masterName: 'Slidev', sectionTitle })
  const ctx = new SlideCtx(slide, deck)
  drawBackground(ctx, background)
  ctx.onDark = true
  const st = { color: C.white, align: 'center', bigH1: true, dark: true }
  const items = buildItems([
    { type: 'heading', level: 1, runs: [{ text: title }] },
    ...(subtitle ? [{ type: 'para', runs: [{ text: subtitle }] }] : []),
  ], st)
  const k = PX
  const region = { x: PAD_X, y: PAD_Y, w: W - 2 * PAD_X, h: H - 2 * PAD_Y }
  // contents: 3 columns, each row as tall as its longest (wrapped) entry
  const cols = Math.min(3, toc.length)
  const colW = 2.6
  const x0 = (W - cols * colW) / 2
  const lineH = 12 * 1.2 / 72
  const rowH = []
  toc.forEach((t, i) => {
    const r = Math.floor(i / 3)
    const lines = countLines([{ text: t, size: 12, font: 'sans' }], (colW - 0.1) * 72 - 12)
    rowH[r] = Math.max(rowH[r] || 0, lines * lineH + 0.1)
  })
  const tocH = toc.length ? sum(rowH) + 0.3 : 0
  const st2 = stackMeasure(items, region.w, k, deck.assets)
  let y = region.y + (region.h - st2.h - tocH) / 2
  drawStack(ctx, items, region.x, y, region.w, st2.h, k, { valign: 'top', align: 'center' })
  y += st2.h + 0.3
  toc.forEach((t, i) => {
    const col = i % 3
    const row = Math.floor(i / 3)
    slide.addText([{ text: t, options: { bullet: { code: '2022', indent: 12 } } }], {
      x: x0 + col * colW, y: y + sum(rowH.slice(0, row)), w: colW - 0.1, h: rowH[row], margin: 0, fontFace: FONTS.sans.face,
      fontSize: 12, color: C.white, valign: 'top', isTextBox: true, objectName: ctx.name('Contents'),
    })
  })
  return { clicks: [], titleName: ctx.titleName, transition: 'fade' }
}

// Footer from the repo's global-bottom.vue: "<text> <slide number>", right- or left-aligned
function footerOpts() {
  const size = S.footer.pt
  const textW = naturalWidthPt([{ text: S.footer.text, size, font: 'mono', italic: true }]) / 72 + 0.12
  const x = S.footer.align === 'left' ? 0.08 : W - 0.32 - textW
  return { x, y: H - FOOT_H - 0.02, w: textW, h: FOOT_H, margin: 0, align: 'right', valign: 'bottom', fontFace: FONTS.mono.face, fontSize: size, italic: true, color: C.footer }
}

function defineMaster(pres) {
  const hasFooter = S.footer && S.footer.text
  const f = hasFooter ? footerOpts() : null
  pres.defineSlideMaster({
    title: 'Slidev',
    background: { color: 'FFFFFF' },
    objects: hasFooter ? [{ text: { text: S.footer.text, options: { ...f } } }] : [],
    ...(hasFooter ? { slideNumber: { x: f.x + f.w + 0.03, y: f.y, w: 0.28, h: FOOT_H, margin: 0, align: 'left', valign: 'bottom', fontFace: FONTS.mono.face, fontSize: f.fontSize, italic: true, color: C.footer } } : {}),
  })
}

module.exports = { renderSlide, renderDeckCover, defineMaster, configure, W, H }
