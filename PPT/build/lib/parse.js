// Converts one Slidev slide's markdown into a list of typed blocks per slot.
// Each block may carry `click` (the v-click step on which it appears).
const MarkdownIt = require('markdown-it')

const md = new MarkdownIt({ html: true, linkify: true, typographer: false })

// ---------- helpers ----------

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s/>]+))`, 'i'))
  return m ? (m[1] ?? m[2] ?? m[3]) : undefined
}
function hasAttr(tag, name) {
  return new RegExp(`\\s${name}(\\s|=|/|>)`, 'i').test(tag)
}
function styleProp(tag, prop) {
  const s = attr(tag, 'style') || ''
  const m = s.match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'i'))
  return m ? m[1].trim() : undefined
}
function px(v) {
  if (v == null) return undefined
  const m = String(v).match(/([\d.]+)/)
  return m ? parseFloat(m[1]) : undefined
}

function parseImgTag(tag) {
  const src = (attr(tag, 'src') || '').replace(/\\/g, '/')
  return {
    type: 'image',
    src,
    alt: attr(tag, 'alt') || '',
    width: px(styleProp(tag, 'width')) ?? px(attr(tag, 'width')),
    float: styleProp(tag, 'float'),
    margin: styleProp(tag, 'margin') || (/(^|\s)(m|mx)-auto(\s|$)/.test(attr(tag, 'class') || '') ? 'auto' : undefined),
    // UnoCSS sizing classes (h-120 = 480px); used when there's no explicit width
    height: px(styleProp(tag, 'height')) ?? (+((attr(tag, 'class') || '').match(/(?:^|\s)h-(\d+)(?:\s|$)/) || [])[1] * 4 || undefined),
    clsWidth: +((attr(tag, 'class') || '').match(/(?:^|\s)w-(\d+)(?:\s|$)/) || [])[1] * 4 || undefined,
    vclick: hasAttr(tag, 'v-click'),
    vafter: hasAttr(tag, 'v-after'),
  }
}

// Find the end index (exclusive) of the <div ...> starting at `start`, honouring nesting.
function balancedDivEnd(str, start) {
  const re = /<div\b[^>]*>|<\/div>/gi
  re.lastIndex = start
  let depth = 0
  let m
  while ((m = re.exec(str))) {
    if (m[0][1] === '/') depth--
    else depth++
    if (depth === 0) return m.index + m[0].length
  }
  return str.length
}

// LaTeX-lite: just enough for the inline maths used in the lessons.
function latexToText(s) {
  return s
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '$1/$2')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\div/g, '÷').replace(/\\times/g, '×').replace(/\\cdot/g, '·')
    .replace(/\\leq?/g, '≤').replace(/\\geq?/g, '≥').replace(/\\neq/g, '≠')
    .replace(/\\[,;: ]/g, ' ').replace(/\\%/g, '%').replace(/\\\$/g, '$')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
}

// ---------- pre-processing ----------

function splitSlots(content) {
  const slots = [{ name: 'default', text: '' }]
  let inFence = false
  for (const line of content.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence
    const m = !inFence && line.match(/^::([\w-]+)::\s*$/)
    if (m) slots.push({ name: m[1], text: '' })
    else slots[slots.length - 1].text += line + '\n'
  }
  return slots.filter((s, i) => i > 0 || s.text.trim())
}

const STANDALONE = /^\s*(<\/?v-clicks?\b[^>]*>|<\/?div\b[^>]*>|(<img\b[^>]*>\s*)+|<br\s*\/?>|<h\d\b[^>]*>.*<\/h\d>|<caption\b.*<\/caption>|<Youtube\b[^>]*>|<x-ph\b[^>]*>)\s*$/i

function preprocess(text, specials) {
  // Hide fenced code blocks while the HTML below is pre-processed (code samples may contain
  // <style>, <img>, <div> ... that must stay exactly as written); restored at the end.
  const fences = []
  {
    const lines = text.split('\n')
    const kept = []
    let open = null
    for (const line of lines) {
      const m = line.match(/^\s*(`{3,}|~{3,})/)
      if (open) {
        open.push(line)
        if (m && m[1][0] === open.marker[0] && m[1].length >= open.marker.length && !line.trim().slice(m[1].length).trim()) {
          fences.push(open.join('\n'))
          kept.push(`\u0000FENCE${fences.length - 1}\u0000`)
          open = null
        }
      } else if (m) {
        open = [line]
        open.marker = m[1]
      } else kept.push(line)
    }
    if (open) kept.push(...open) // unterminated fence: leave as is
    text = kept.join('\n')
  }
  const restoreFences = s => s.replace(/\u0000FENCE(\d+)\u0000/g, (_, i) => fences[+i])

  // Extract <style> blocks (only table header colour / cell alignment are used)
  const tableStyle = {}
  text = text.replace(/<style>([\s\S]*?)<\/style>/gi, (_, css) => {
    const th = css.match(/table\s+th\s*\{([^}]*)\}/i)
    const td = css.match(/table\s+td\s*\{([^}]*)\}/i)
    if (th) {
      const bg = th[1].match(/background-color:\s*#([0-9a-f]{3,6})/i)
      if (bg) tableStyle.headerBg = bg[1].length === 3 ? bg[1].split('').map(c => c + c).join('') : bg[1]
    }
    if (td) {
      const al = td[1].match(/text-align:\s*(\w+)/i)
      if (al) tableStyle.cellAlign = al[1]
    }
    return ''
  })

  // Extract complex HTML constructs into placeholders
  const put = obj => { specials.push(obj); return `\n\n<x-ph id="${specials.length - 1}"/>\n\n` }

  let idx
  while ((idx = text.search(/<div class="grid[^"]*">/i)) !== -1) {
    const end = balancedDivEnd(text, idx)
    const html = text.slice(idx, end)
    const cards = []
    const cardRe = /<div class="([^"]*)">([\s\S]*?)<\/div>/gi
    let m
    const inner = html.replace(/^<div[^>]*>/, '')
    while ((m = cardRe.exec(inner))) {
      const color = (m[1].match(/bg-(\w+)-(\d+)/) || [])[1]
      const img = m[2].match(/<img\b[^>]*>/i)
      cards.push({
        color,
        image: img ? parseImgTag(img[0]) : null,
        title: (m[2].match(/<h\d[^>]*>([\s\S]*?)<\/h\d>/i) || [])[1]?.trim() || '',
        text: (m[2].match(/<p[^>]*>([\s\S]*?)<\/p>/i) || [])[1]?.trim() || '',
      })
    }
    text = text.slice(0, idx) + put({ type: 'grid', cards }) + text.slice(end)
  }
  while ((idx = text.search(/<div class="flex justify-center">/i)) !== -1) {
    const end = balancedDivEnd(text, idx)
    const imgs = (text.slice(idx, end).match(/<img\b[^>]*>/gi) || []).map(parseImgTag)
    text = text.slice(0, idx) + put({ type: 'imagerow', align: 'center', images: imgs }) + text.slice(end)
  }
  // Pure-HTML islands (e.g. mock-ups of a web form): a <div> whose contents have no blank line,
  // so there is no markdown inside. These are rendered to images exactly as the browser shows them.
  {
    let pos = 0
    const re = /^[ \t]*<div\b[^>]*>/gim
    for (;;) {
      re.lastIndex = pos
      const m = re.exec(text)
      if (!m) break
      const start = m.index + m[0].length - m[0].trimStart().length
      const end = balancedDivEnd(text, start)
      const region = text.slice(start, end)
      if (!/\n[ \t]*\n/.test(region) && /<\/div>\s*$/i.test(region) && !/class="note"/.test(m[0])) {
        const ph = put({ type: 'html', html: region })
        text = text.slice(0, start) + ph + text.slice(end)
        pos = start + ph.length
      } else pos = m.index + m[0].length
    }
  }
  text = text.replace(/<SlidevVideo\b([^>]*)>([\s\S]*?)<\/SlidevVideo>/gi, (_, attrs, inner) => {
    const src = attr(inner, 'src')
    return put({ type: 'video', src })
  })
  // Browsers tolerate `width="200px"style="..."` (no space between attributes); CommonMark doesn't
  text = text.replace(/<img\b[^>]*>/gi, tag => tag.replace(/"(?=[a-zA-Z-]+=)/g, '" '))

  // Make standalone HTML lines their own blocks (code fences are still masked here)
  const out = []
  for (const line of text.split('\n')) {
    if (STANDALONE.test(line)) out.push('', line.trim(), '')
    else out.push(line)
  }
  return { text: restoreFences(out.join('\n')), tableStyle }
}

// ---------- inline ----------

function inlineRuns(inlineToken) {
  const runs = []
  const st = { b: 0, i: 0, link: [], mark: [] }
  const push = (text, extra = {}) => {
    if (!text) return
    runs.push({
      text,
      b: st.b > 0,
      i: st.i > 0,
      link: st.link[st.link.length - 1],
      mark: st.mark[st.mark.length - 1],
      ...extra,
    })
  }
  for (const t of inlineToken.children || []) {
    switch (t.type) {
      case 'text': pushText(t.content); break
      case 'strong_open': st.b++; break
      case 'strong_close': st.b--; break
      case 'em_open': st.i++; break
      case 'em_close': st.i--; break
      case 'code_inline': push(t.content, { code: true }); break
      case 'link_open': st.link.push(t.attrGet('href')); break
      case 'link_close': st.link.pop(); break
      case 'softbreak': push(' '); break
      case 'hardbreak': runs.push({ br: true }); break
      case 'html_inline': {
        const tag = t.content
        if (/^<br\b/i.test(tag)) runs.push({ br: true })
        else if (/^<span\b/i.test(tag)) {
          const m = tag.match(/v-mark\.(\w+)(?:\.(\w+))?/)
          st.mark.push(m ? (m[2] || m[1]) : null)
        } else if (/^<\/span>/i.test(tag)) st.mark.pop()
        else if (/^<strong>/i.test(tag)) st.b++
        else if (/^<\/strong>/i.test(tag)) st.b--
        else if (/^<em>/i.test(tag)) st.i++
        else if (/^<\/em>/i.test(tag)) st.i--
        else if (/^<img\b/i.test(tag)) {
          const img = parseImgTag(tag)
          push(img.alt ? `[${img.alt}]` : '[image]', { inlineImage: img })
        }
        break
      }
      case 'image': push(`[${t.content}]`); break
      default: if (t.content) pushText(t.content)
    }
  }
  function pushText(s) {
    // inline KaTeX, using KaTeX's delimiter rule: the opening $ is followed by non-space and the
    // closing $ follows non-space and is not followed by a digit (so "$10 ... $10" stays literal)
    const re = /\$(?=[^\s$])((?:[^$\\\n]|\\.)*?[^\s$\\])\$(?!\d)/g
    let last = 0
    let m
    while ((m = re.exec(s))) {
      push(s.slice(last, m.index))
      push(latexToText(m[1]), { math: true })
      last = m.index + m[0].length
    }
    push(s.slice(last))
  }
  return runs
}

function plainHtmlText(s) {
  return s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()
}

// ---------- block parsing ----------

function parseSlot(text, ctx) {
  const specials = []
  const pre = preprocess(text, specials)
  const tokens = md.parse(pre.text, {})
  const root = { children: [] }
  const containers = [root] // note divs nest blocks
  const clickStack = [] // {kind:'clicks', depth} | {kind:'click', step}
  const listStack = [] // {ordered, start, count}
  let curList = null
  let itemStep = [] // step of the current item at each list level

  const emit = b => {
    containers[containers.length - 1].children.push(b)
    return b
  }
  const topClick = () => clickStack[clickStack.length - 1]
  // Click step for a non-list block at this point
  const blockClick = () => {
    const c = topClick()
    if (!c) return undefined
    if (c.kind === 'click') return c.step
    return ++ctx.step
  }

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    switch (t.type) {
      case 'heading_open': {
        const runs = inlineRuns(tokens[i + 1])
        emit({ type: 'heading', level: +t.tag.slice(1), runs, click: blockClick() })
        i += 2
        break
      }
      case 'bullet_list_open':
      case 'ordered_list_open': {
        const ordered = t.type === 'ordered_list_open'
        listStack.push({ ordered, start: ordered ? +(t.attrGet('start') || 1) : 1, count: 0 })
        if (listStack.length === 1 && !curList) curList = emit({ type: 'list', items: [] })
        break
      }
      case 'bullet_list_close':
      case 'ordered_list_close':
        listStack.pop()
        if (!listStack.length) curList = null
        break
      case 'list_item_open': {
        const lvl = listStack.length - 1
        const L = listStack[lvl]
        L.count++
        const c = topClick()
        let step
        if (c && c.kind === 'click') step = c.step
        else if (c && c.kind === 'clicks') step = lvl < c.depth ? ++ctx.step : itemStep[lvl - 1]
        itemStep[lvl] = step
        L.pendingItem = true
        break
      }
      case 'paragraph_open': {
        const inline = tokens[i + 1]
        i += 2
        if (listStack.length) {
          if (!curList) curList = emit({ type: 'list', items: [] })
          const lvl = listStack.length - 1
          const L = listStack[lvl]
          curList.items.push({
            level: lvl,
            ordered: L.ordered,
            number: L.start + L.count - 1,
            listStart: L.start,
            bullet: !!L.pendingItem,
            runs: inlineRuns(inline),
            click: itemStep[lvl],
          })
          L.pendingItem = false
          break
        }
        // paragraph made only of images / placeholders
        const kids = (inline.children || []).filter(k => !(k.type === 'text' && !k.content.trim()) && k.type !== 'softbreak')
        if (kids.length && kids.every(k => k.type === 'html_inline' && /^<img\b/i.test(k.content))) {
          const c = blockClick()
          for (const k of kids) emit({ ...parseImgTag(k.content), click: c })
          break
        }
        emit({ type: 'para', runs: inlineRuns(inline), click: blockClick() })
        break
      }
      case 'fence': {
        const info = t.info.trim()
        const lang = info.split(/[\s{]/)[0]
        const block = lang === 'mermaid'
          ? { type: 'mermaid', code: t.content, scale: +((info.match(/scale:\s*([\d.]+)/) || [])[1] || 1) }
          : { type: 'code', lang, code: t.content.replace(/\n$/, '') }
        if (listStack.length) curList = null // a block inside a list breaks the list box
        block.click = blockClick()
        emit(block)
        break
      }
      case 'table_open': {
        const table = { type: 'table', header: [], rows: [], style: pre.tableStyle, click: blockClick() }
        let row = null
        for (i++; tokens[i].type !== 'table_close'; i++) {
          const k = tokens[i]
          if (k.type === 'tr_open') row = []
          else if (k.type === 'tr_close') (table.header.length ? table.rows : table.header).push(row)
          else if (k.type === 'inline') row.push(inlineRuns(k))
        }
        // table.header is [[cells]] after the first push; flatten
        table.header = table.header[0] || []
        emit(table)
        break
      }
      case 'html_block': {
        const h = t.content.trim()
        let m
        if ((m = h.match(/^<v-clicks\b([^>]*)>$/i))) {
          clickStack.push({ kind: 'clicks', depth: +(attr(m[1], 'depth') || 1) })
        } else if (/^<\/v-clicks>$/i.test(h)) {
          clickStack.pop()
        } else if (/^<v-click\b[^>]*>$/i.test(h)) {
          clickStack.push({ kind: 'click', step: ++ctx.step })
        } else if (/^<\/v-click>$/i.test(h)) {
          clickStack.pop()
        } else if ((m = h.match(/^<div\b([^>]*)>$/i))) {
          if (/class="note"/.test(m[1])) {
            const note = emit({ type: 'note', children: [], click: blockClick() })
            // a note inside v-clicks reveals as one unit
            note._pushedClick = !!topClick()
            if (note._pushedClick) clickStack.push({ kind: 'click', step: note.click })
            containers.push(note)
          } else containers.push(containers[containers.length - 1]) // transparent div
        } else if (/^<\/div>$/i.test(h)) {
          const c = containers.pop()
          if (c._pushedClick) clickStack.pop()
        } else if (/^<img\b/i.test(h)) {
          for (const tag of h.match(/<img\b[^>]*>/gi)) {
            const img = parseImgTag(tag)
            img.click = img.vclick ? ++ctx.step : img.vafter ? ctx.step || undefined : blockClick()
            emit(img)
          }
        } else if (/^<br\b/i.test(h)) {
          emit({ type: 'spacer' })
        } else if ((m = h.match(/^<h(\d)\b([^>]*)>([\s\S]*)<\/h\d>$/i))) {
          emit({
            type: 'heading',
            level: +m[1],
            runs: [{ text: plainHtmlText(m[3]) }],
            align: /text-align:\s*center/.test(m[2]) ? 'center' : undefined,
            click: blockClick(),
          })
        } else if ((m = h.match(/^<caption\b[^>]*>([\s\S]*)<\/caption>$/i))) {
          emit({ type: 'para', caption: true, runs: [{ text: plainHtmlText(m[1]) }], click: blockClick() })
        } else if (/^<(ul|ol)\b[^>]*>[\s\S]*<\/(ul|ol)>$/i.test(h)) {
          // raw HTML list (e.g. the rendered result next to an HTML code sample)
          const ordered = /^<ol/i.test(h)
          const items = [...h.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((li, i) => ({
            level: 0, ordered, number: i + 1, listStart: 1, bullet: true, runs: [{ text: plainHtmlText(li[1]) }],
          }))
          const c = blockClick()
          items.forEach(it => { it.click = c })
          emit({ type: 'list', items })
        } else if (/^<table\b[^>]*>[\s\S]*<\/table>$/i.test(h)) {
          // raw HTML table
          const rows = [...h.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(r => ({
            th: /<th\b/i.test(r[1]),
            cells: [...r[1].matchAll(/<t([hd])\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(c => [{ text: plainHtmlText(c[2]) }]),
          }))
          const header = rows.length && rows[0].th ? rows.shift().cells : []
          emit({ type: 'table', header, rows: rows.map(r => r.cells), style: pre.tableStyle, click: blockClick() })
        } else if (/^<p\b[^>]*>[\s\S]*<\/p>$/i.test(h)) {
          // a raw <p>: keep its text (and inline <code>) as an ordinary paragraph
          const inner = h.replace(/^<p\b[^>]*>|<\/p>$/gi, '').replace(/<code>([\s\S]*?)<\/code>/gi, '`$1`').replace(/<(?!\/?(strong|em|b|i)\b)[^>]+>/gi, '')
          emit({ type: 'para', runs: inlineRuns(md.parseInline(inner, {})[0]), click: blockClick() })
        } else if (/^<Youtube\b/i.test(h)) {
          emit({ type: 'youtube', id: attr(h, 'id'), width: px(attr(h, 'width')) || 550, height: px(attr(h, 'height')) || 350 })
        } else if ((m = h.match(/^<x-ph id="(\d+)"\/>$/))) {
          const s = specials[+m[1]]
          emit({ ...s, click: s.type === 'video' ? undefined : blockClick() })
        } else if (/^<!--/.test(h) || /^<Toc[\s/>]/i.test(h)) {
          // comments; <Toc> is rendered on the deck's title slide
        } else {
          console.warn('  ! unhandled html block:', h.slice(0, 80))
        }
        break
      }
      case 'blockquote_open': {
        const q = emit({ type: 'quote', children: [], click: blockClick() })
        q._pushedClick = !!topClick()
        if (q._pushedClick) clickStack.push({ kind: 'click', step: q.click })
        containers.push(q)
        break
      }
      case 'blockquote_close': {
        const q = containers.pop()
        if (q._pushedClick) clickStack.pop()
        break
      }
      case 'hr':
        break
      default:
        break
    }
  }
  return root.children
}

// Parse one slide (from @slidev/parser) into { layout, fm, slots: {name: blocks}, note }
function parseSlide(slide) {
  const ctx = { step: 0 }
  const slots = {}
  for (const s of splitSlots(slide.content)) slots[s.name] = parseSlot(s.text, ctx)
  return {
    fm: slide.frontmatter || {},
    // build.js merges the headmatter `defaults:` into the frontmatter first; Slidev's own default is `default`
    layout: (slide.frontmatter && slide.frontmatter.layout) || 'default',
    slots,
    note: slide.note,
    steps: ctx.step,
    source: slide.filepath,
  }
}

module.exports = { parseSlide }
