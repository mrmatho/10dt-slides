// Text measurement for layout. Character advance widths are measured once with
// headless Chromium (using the real installed fonts) and cached in .cache/metrics.json.
const fs = require('fs')
const path = require('path')
const { launchBrowser } = require('./browser')

// PowerPoint lays lines out at 1.2 x font size (x lineSpacingMultiple) for all three fonts
// (measured via COM: BoundHeight / lines / size = 1.200 at 100%)
const FONTS = {
  sans: { face: 'Segoe UI', lineFactor: 1.2 },
  semi: { face: 'Segoe UI Semibold', lineFactor: 1.2, weight: 600 }, // headings in decks with semibold titles
  mono: { face: 'Consolas', lineFactor: 1.2 },
  serif: { face: 'Georgia', lineFactor: 1.2 },
}

const EXTRA_CHARS = '–—‘’“”…•÷×·≤≥≠→←✓✔✗❌⭐°€£©®™​'

let METRICS = null

async function loadMetrics(cacheDir) {
  const file = path.join(cacheDir, 'metrics-v2.json')
  if (fs.existsSync(file)) {
    METRICS = JSON.parse(fs.readFileSync(file, 'utf8'))
    return
  }
  const chars = []
  for (let c = 32; c < 127; c++) chars.push(String.fromCharCode(c))
  for (let c = 160; c < 256; c++) chars.push(String.fromCharCode(c))
  for (const ch of EXTRA_CHARS) chars.push(ch)
  const browser = await launchBrowser()
  const page = await browser.newPage()
  const specs = {}
  for (const [key, f] of Object.entries(FONTS)) {
    for (const variant of ['normal', 'bold', 'italic', 'bolditalic']) {
      const weight = f.weight || (variant.includes('bold') ? 700 : 400)
      const style = variant.includes('italic') ? 'italic' : 'normal'
      const family = f.weight ? f.face.replace(/ Semibold$/, '') : f.face
      specs[`${key}-${variant}`] = `${style} ${weight} 1000px '${family}'`
    }
  }
  METRICS = await page.evaluate(({ specs, chars }) => {
    const c = document.createElement('canvas').getContext('2d')
    const out = {}
    for (const [k, font] of Object.entries(specs)) {
      c.font = font
      const w = {}
      for (const ch of chars) w[ch] = c.measureText(ch).width / 1000
      out[k] = w
    }
    return out
  }, { specs, chars })
  await browser.close()
  fs.mkdirSync(cacheDir, { recursive: true })
  fs.writeFileSync(file, JSON.stringify(METRICS))
}

function charWidthEm(ch, font, bold, italic) {
  const v = (bold ? 'bold' : '') + (italic ? 'italic' : '') || 'normal'
  const table = METRICS[`${font}-${v}`]
  if (ch in table) return table[ch]
  if (ch.codePointAt(0) > 0x2000) return 1.0 // emoji / symbols: assume wide
  return 0.55
}

// runs: [{text, size(pt), font, bold, italic, br}] -> number of wrapped lines at width (pt)
function countLines(runs, widthPt) {
  const chars = []
  for (const r of runs) {
    if (r.br) { chars.push({ br: true }); continue }
    for (const ch of r.text) chars.push({ ch, w: charWidthEm(ch, r.font, r.bold, r.italic) * r.size })
  }
  if (!chars.length) return 1
  let lines = 1
  let lineW = 0
  let wordW = 0 // width of the current unbroken word
  for (const c of chars) {
    if (c.br) { lines++; lineW = 0; wordW = 0; continue }
    if (c.ch === ' ') {
      lineW += c.w
      wordW = 0
      continue
    }
    if (lineW + c.w > widthPt && lineW > 0) {
      // wrap: move the current word to the next line (or break it if it alone is too long)
      if (wordW > 0 && wordW + c.w <= widthPt) {
        lines++
        lineW = wordW + c.w
        wordW += c.w
      } else {
        lines++
        lineW = c.w
        wordW = c.w
      }
      continue
    }
    lineW += c.w
    wordW += c.w
    if (c.ch === '-' || c.ch === '/') wordW = 0
  }
  return lines
}

function naturalWidthPt(runs) {
  let best = 0
  let cur = 0
  for (const r of runs) {
    if (r.br) { best = Math.max(best, cur); cur = 0; continue }
    for (const ch of r.text) cur += charWidthEm(ch, r.font, r.bold, r.italic) * r.size
  }
  return Math.max(best, cur)
}

module.exports = { FONTS, loadMetrics, countLines, naturalWidthPt }
