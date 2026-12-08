// Prepares images for PowerPoint: converts formats PowerPoint handles poorly (webp/avif/svg)
// to PNG, renders Mermaid diagrams, generates cover gradients and fetches YouTube posters.
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const sharp = require('sharp')
const { launchBrowser } = require('./browser')

class Assets {
  constructor({ publicDir, cacheDir, repoRoot, mermaidConfig }) {
    this.mermaidConfig = mermaidConfig || {}
    this.publicDir = publicDir
    this.cacheDir = cacheDir
    this.repoRoot = repoRoot
    fs.mkdirSync(path.join(cacheDir, 'img'), { recursive: true })
    this.mermaidQueue = []
  }

  // Returns { path, w, h } (pixel dims) or null if the image is missing.
  async image(src) {
    const rel = src.replace(/^\//, '')
    const file = path.join(this.publicDir, rel)
    if (!fs.existsSync(file)) {
      console.warn(`  ! missing image ${src}`)
      return null
    }
    const ext = path.extname(file).toLowerCase()
    const src0 = await sharp(file, ext === '.svg' ? { density: 300 } : {}).metadata()
    let out = file
    const opaque = !src0.hasAlpha
    const big = fs.statSync(file).size > 800 * 1024 || src0.width > 2400
    // PowerPoint handles webp/avif/svg poorly -> PNG; large opaque images -> high-quality JPEG
    // (keeps the decks small; slides never need more than ~1920px)
    if (['.webp', '.avif', '.svg', '.gif'].includes(ext) || (big && ext !== '.svg')) {
      const asJpeg = opaque && ext !== '.svg' && ext !== '.gif'
      out = path.join(this.cacheDir, 'img', rel.replace(/[\\/]/g, '_') + (asJpeg ? '.jpg' : '.png'))
      if (!fs.existsSync(out)) {
        let img = sharp(file, ext === '.svg' ? { density: 300 } : {})
        if (ext !== '.svg' && src0.width > 1920) img = img.resize({ width: 1920 })
        await (asJpeg ? img.jpeg({ quality: 90, mozjpeg: true }) : img.png({ compressionLevel: 9 })).toFile(out)
      }
    }
    const meta = await sharp(out).metadata()
    let w = meta.width
    let h = meta.height
    if (ext === '.svg') {
      // keep CSS-pixel size for SVGs (rendered at 300dpi = 3.125x)
      w = Math.round(w / 3.125)
      h = Math.round(h / 3.125)
    }
    return { path: out, w, h }
  }

  async gradient(name, from, to) {
    const out = path.join(this.cacheDir, 'img', `gradient-${name}.png`)
    if (!fs.existsSync(out)) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
        <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#${from}"/><stop offset="1" stop-color="#${to}"/></linearGradient></defs>
        <rect width="1920" height="1080" fill="url(#g)"/></svg>`
      await sharp(Buffer.from(svg)).png().toFile(out)
    }
    return { path: out, w: 1920, h: 1080 }
  }

  async youtubePoster(id) {
    const out = path.join(this.cacheDir, 'img', `yt-${id}.jpg`)
    if (!fs.existsSync(out)) {
      try {
        const res = await fetch(`https://img.youtube.com/vi/${id}/hqdefault.jpg`)
        if (!res.ok) throw new Error(res.status)
        fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()))
      } catch (e) {
        console.warn(`  ! could not fetch YouTube poster for ${id}: ${e.message}`)
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#202020"/>
          <polygon points="280,130 280,230 370,180" fill="#ffffff"/></svg>`
        await sharp(Buffer.from(svg)).jpeg().toFile(out)
      }
    }
    return 'data:image/jpeg;base64,' + fs.readFileSync(out).toString('base64')
  }

  // Poster frame for an embedded video (needs ffmpeg on PATH; falls back to PowerPoint's default)
  videoPoster(file) {
    const out = path.join(this.cacheDir, 'img', 'poster-' + path.basename(file) + '.jpg')
    if (!fs.existsSync(out)) {
      try {
        require('child_process').execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '3', '-i', file, '-frames:v', '1', '-q:v', '3', out])
      } catch (e) {
        console.warn('  ! could not extract a video poster (is ffmpeg installed?)')
        return undefined
      }
    }
    return 'data:image/jpeg;base64,' + fs.readFileSync(out).toString('base64')
  }

  // Mermaid diagrams are queued, then rendered together in one browser session.
  mermaidKey(code) {
    return crypto.createHash('sha1').update(JSON.stringify(this.mermaidConfig) + code).digest('hex').slice(0, 12)
  }

  async renderMermaid(codes) {
    const todo = codes.filter(c => !fs.existsSync(this.mermaidPath(c)))
    if (todo.length) {
      const browser = await launchBrowser()
      const page = await browser.newPage({ deviceScaleFactor: 3 })
      const dist = path.join(this.repoRoot, 'node_modules', 'mermaid', 'dist')
      const lib = ['mermaid.min.js', 'mermaid.js'].map(f => path.join(dist, f)).find(f => fs.existsSync(f))
      await page.setContent('<html><body style="margin:0;background:transparent"><div id="out" style="display:inline-block"></div></body></html>')
      await page.addScriptTag({ path: lib })
      await page.evaluate(cfg => mermaid.initialize({ startOnLoad: false, theme: 'default', fontFamily: 'Segoe UI, sans-serif', ...cfg }), this.mermaidConfig)
      for (const code of todo) {
        const ok = await page.evaluate(async code => {
          try {
            const { svg } = await mermaid.render('m' + Math.random().toString(36).slice(2), code)
            document.getElementById('out').innerHTML = svg
            return true
          } catch (e) {
            return String(e)
          }
        }, code)
        if (ok !== true) { console.warn('  ! mermaid failed:', ok); continue }
        const el = await page.$('#out svg')
        await el.screenshot({ path: this.mermaidPath(code), omitBackground: true })
      }
      await browser.close()
    }
  }

  // ---- HTML islands, styled with the repo's own UnoCSS (Tailwind-compatible) utilities ----
  htmlKey(html, width) {
    return crypto.createHash('sha1').update(width + html).digest('hex').slice(0, 12)
  }

  htmlPath(html, width) {
    return path.join(this.cacheDir, 'img', `html-${this.htmlKey(html, width)}.png`)
  }

  async renderHtml(list) {
    const todo = list.filter(i => !fs.existsSync(this.htmlPath(i.html, i.width)))
    if (!todo.length) return
    const { pathToFileURL } = require('url')
    const nm = path.join(this.repoRoot, 'node_modules')
    const { createGenerator } = await import(pathToFileURL(path.join(nm, '@unocss', 'core', 'dist', 'index.mjs')).href)
    const { presetWind3 } = await import(pathToFileURL(path.join(nm, '@unocss', 'preset-wind3', 'dist', 'index.mjs')).href)
    const uno = await createGenerator({ presets: [presetWind3()] })
    const reset = fs.readFileSync(path.join(nm, '@unocss', 'reset', 'tailwind.css'), 'utf8')
    const browser = await launchBrowser()
    const page = await browser.newPage({ deviceScaleFactor: 3 })
    for (const item of todo) {
      const { css } = await uno.generate(item.html, { preflights: false })
      await page.setContent(`<html><head><style>${reset}
        body { margin: 0; background: transparent; font-family: 'Segoe UI', sans-serif; font-size: 16px; line-height: 1.4; color: #1f2937; }
        #island { width: ${item.width}px; padding: 2px; }
        code { font-family: Consolas, monospace; font-size: 0.9em; }
        ${css}</style></head><body><div id="island">${item.html}</div></body></html>`)
      // capture the island's root element by its box (it may be absolutely positioned, hidden, or empty)
      const box = await page.evaluate(() => {
        const el = document.querySelector('#island > *')
        if (!el) return null
        const r = el.getBoundingClientRect()
        return { x: r.left, y: r.top, width: r.width, height: r.height }
      })
      if (!box || box.width < 2 || box.height < 2) {
        console.warn('  ! HTML block renders as nothing visible, skipped:', item.html.replace(/\s+/g, ' ').slice(0, 80))
        continue
      }
      await page.setViewportSize({ width: Math.ceil(Math.max(1280, box.x + box.width + 4)), height: Math.ceil(Math.max(720, box.y + box.height + 4)) })
      await page.screenshot({ path: this.htmlPath(item.html, item.width), clip: box, omitBackground: true })
    }
    await browser.close()
  }

  async html(html, width) {
    const p = this.htmlPath(html, width)
    if (!fs.existsSync(p)) return null
    const meta = await sharp(p).metadata()
    return { path: p, w: meta.width / 3, h: meta.height / 3 }
  }

  mermaidPath(code) {
    return path.join(this.cacheDir, 'img', `mermaid-${this.mermaidKey(code)}.png`)
  }

  async mermaid(code) {
    const p = this.mermaidPath(code)
    if (!fs.existsSync(p)) return null
    const meta = await sharp(p).metadata()
    return { path: p, w: meta.width / 3, h: meta.height / 3 }
  }
}

module.exports = { Assets }
