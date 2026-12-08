// Exports this repo's Slidev lessons into one PowerPoint deck per topic (see ppt.config.js).
//   node build.js            -> builds every deck
//   node build.js 1 3        -> builds decks 1 and 3 only
// The code in lib/ is shared between the slide repos; everything repo-specific is in ppt.config.js.
const fs = require('fs')
const path = require('path')
const pptxgen = require('pptxgenjs')
const config = require('./ppt.config')
const { parseSlide } = require('./lib/parse')
const { Assets } = require('./lib/assets')
const { loadMetrics } = require('./lib/metrics')
const { renderSlide, renderDeckCover, defineMaster, configure } = require('./lib/render')
const { postprocess } = require('./lib/postprocess')

const REPO = path.resolve(__dirname, '..', '..')
const OUT = path.resolve(__dirname, '..')
const CACHE = path.join(__dirname, '.cache')
const CODE_LANGS = ['python', 'json', 'javascript', 'typescript', 'html', 'css', 'sql', 'bash', 'shellscript', 'powershell', 'bat', 'gdscript', 'markdown', 'yaml']

async function shiki() {
  const { createHighlighter } = await import('shiki')
  const hl = await createHighlighter({ themes: ['vitesse-light'], langs: [] })
  for (const l of CODE_LANGS) await hl.loadLanguage(l).catch(() => {})
  const loaded = new Set(hl.getLoadedLanguages())
  return (code, lang) => {
    try {
      return hl.codeToTokensBase(code, { lang: loaded.has(lang) ? lang : 'text', theme: 'vitesse-light' })
    } catch {
      return code.split('\n').map(l => [{ content: l }])
    }
  }
}

function firstHeading(s) {
  for (const blocks of Object.values(s.slots)) for (const b of blocks) if (b.type === 'heading') return b.runs.map(r => r.text || '').join('')
  return '(untitled)'
}

function firstPara(s) {
  for (const b of s.slots.default || []) {
    if (b.type === 'para' || (b.type === 'heading' && b.level > 1)) return b.runs.map(r => r.text || '').join('')
  }
  return null
}

async function main() {
  const only = process.argv.slice(2).map(Number).filter(Boolean)
  const { loadPage } = await import('./lib/slides.mjs')
  configure(config.style)
  await loadMetrics(CACHE)
  const assets = new Assets({ publicDir: path.join(REPO, 'public'), cacheDir: CACHE, repoRoot: REPO, mermaidConfig: config.mermaid })
  const highlight = await shiki()

  // ---- slides.md: headmatter defaults, the welcome slide, page order and inline slides ----
  const top = loadPage(path.join(REPO, 'slides.md'))
  const head = top[0].frontmatter
  const defaults = head.defaults || {}
  const withDefaults = s => ({ ...s, frontmatter: { transition: head.transition, ...defaults, ...s.frontmatter } })
  const welcome = parseSlide({ ...top[0], frontmatter: {} })
  const units = [] // { page } | { inline: parsedSlide }
  for (const s of top.slice(1)) {
    if (s.frontmatter.hide === true) continue
    if (s.frontmatter.src) {
      const m = s.frontmatter.src.match(/pages\/([\w-]+)\.md$/)
      if (m) units.push({ page: m[1] })
    } else units.push({ inline: parseSlide(withDefaults(s)) })
  }
  const deckOf = new Map()
  for (const [i, d] of config.decks.entries()) for (const p of d.pages) deckOf.set(p, i)
  for (const u of units) if (u.page && !deckOf.has(u.page)) console.warn(`! page ${u.page} is in slides.md but not assigned to a deck`)
  // inline slides belong with the next page (or the previous one at the end)
  units.forEach((u, i) => {
    if (u.page) { u.deck = deckOf.get(u.page); return }
    const next = units.slice(i + 1).find(x => x.page && deckOf.has(x.page))
    const prev = units.slice(0, i).reverse().find(x => x.page && deckOf.has(x.page))
    u.deck = next ? deckOf.get(next.page) : prev ? deckOf.get(prev.page) : 0
  })

  for (const [di, deck] of config.decks.entries()) {
    if (only.length && !only.includes(di + 1)) continue
    console.log(`\n== ${deck.file}`)
    // sections: one per page; consecutive inline slides from slides.md share one
    const sections = []
    for (const u of units.filter(u => u.deck === di)) {
      if (u.page) {
        const slides = loadPage(path.join(REPO, 'pages', u.page + '.md')).map(s => parseSlide(withDefaults(s)))
        sections.push({ title: config.sectionNames[u.page] || u.page, slides })
      } else {
        const last = sections[sections.length - 1]
        if (last && last.inline) last.slides.push(u.inline)
        else sections.push({ title: config.inlineSectionName || 'Introduction', slides: [u.inline], inline: true })
      }
    }

    // ---- prepare assets ----
    const images = new Map()
    const mermaid = new Map()
    const posters = new Map()
    const videos = new Map()
    const wantImage = async src => { if (src && !images.has(src) && !/^https?:/.test(src)) images.set(src, await assets.image(src)) }
    const mermaidCodes = []
    const htmlIslands = []
    const htmlAssets = new Map()
    const walk = async (blocks, width = 860) => {
      for (const b of blocks) {
        if (b.type === 'html') { b.width = width; htmlIslands.push({ html: b.html, width }) }
        if (b.type === 'image') await wantImage(b.src)
        if (b.type === 'imagerow') for (const i of b.images) await wantImage(i.src)
        if (b.type === 'grid') for (const c of b.cards) if (c.image) await wantImage(c.image.src)
        if (b.type === 'note' || b.type === 'quote') await walk(b.children)
        if (b.type === 'mermaid') mermaidCodes.push(b.code)
        if (b.type === 'youtube') posters.set(b.id, await assets.youtubePoster(b.id))
        if (b.type === 'video') {
          const f = path.join(REPO, 'public', b.src.replace(/^\//, ''))
          if (fs.existsSync(f)) videos.set(b.src, { path: f, poster: assets.videoPoster(f) })
          else console.warn(`  ! missing video ${b.src}`)
        }
      }
    }
    for (const sec of sections) for (const s of sec.slides) {
      // islands are rendered at the CSS width of the column they sit in
      for (const [slot, blocks] of Object.entries(s.slots)) await walk(blocks, ['left', 'right'].includes(slot) || s.layout === 'two-cols' ? 400 : 860)
      if (s.fm.image) await wantImage(s.fm.image)
      if (s.fm.background && !/^https?:/.test(s.fm.background)) await wantImage(s.fm.background)
    }
    await assets.renderHtml(htmlIslands)
    for (const i of htmlIslands) htmlAssets.set(i.width + i.html, await assets.html(i.html, i.width))
    await assets.renderMermaid(mermaidCodes)
    for (const c of mermaidCodes) mermaid.set(c, await assets.mermaid(c))
    const gradient = await assets.gradient(`deck${di + 1}`, ...deck.gradient)

    // ---- build ----
    const pres = new pptxgen()
    pres.layout = 'LAYOUT_16x9'
    pres.author = config.course
    pres.title = deck.title
    pres.subject = config.course
    pres.theme = { headFontFace: 'Segoe UI', bodyFontFace: 'Segoe UI' }
    defineMaster(pres)
    const ctx = {
      pres,
      highlight,
      assets: { images, mermaid, posters, videos, html: htmlAssets },
      coverImage: bg => (bg && images.get(bg)) || gradient,
    }

    const infos = []
    const toc = []
    for (const sec of sections) for (const s of sec.slides) if (s.fm.hideInToc === false) toc.push(s.fm.title && s.fm.title !== 'LI & SC' ? s.fm.title : firstHeading(s))
    pres.addSection({ title: 'Title' })
    // The first deck opens with the course's own welcome slide; the others get a title slide
    infos.push(renderDeckCover(ctx, {
      title: di === 0 ? firstHeading(welcome) : deck.title,
      subtitle: di === 0 ? firstPara(welcome) : config.course,
      toc,
      background: gradient,
      sectionTitle: 'Title',
    }))
    for (const sec of sections) {
      pres.addSection({ title: sec.title })
      for (const s of sec.slides) {
        if (s.fm.hide === true || s.fm.disabled === true) continue
        // a trailing `---` at the end of a page file produces an empty slide; skip those
        if (!Object.values(s.slots).some(b => b.length) && !s.fm.background && !s.fm.image) continue
        try {
          infos.push(renderSlide(ctx, s, sec.title))
        } catch (e) {
          console.error(`  ! failed on ${sec.title} slide "${firstHeading(s)}":`, e.stack)
          process.exitCode = 1
        }
      }
    }
    const file = path.join(OUT, deck.file)
    await pres.writeFile({ fileName: file })
    const bulletColor = config.style && config.style.bullets && config.style.bullets.color
    const r = await postprocess(file, infos, { bulletColor })
    console.log(`   ${infos.length} slides, ${r.animated} with click animations -> ${file}`)
  }
}

main().catch(e => { console.error(e); process.exit(1) })
