// Post-processes the pptxgenjs output:
//  * turns each slide's title text box into a real title placeholder (outline view, accessibility)
//  * adds slide transitions (Slidev `fade` / `slide-up`)
//  * adds "Appear" on-click animations reproducing Slidev's v-click / v-clicks reveals
const fs = require('fs')
const JSZip = require('jszip')

function esc(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function shapeId(xml, name) {
  const m = xml.match(new RegExp(`<p:cNvPr id="(\\d+)" name="${esc(name)}"`))
  return m ? m[1] : null
}

function makeTitlePlaceholder(xml, name) {
  const re = new RegExp(`(<p:cNvPr id="\\d+" name="${esc(name)}"[^>]*?/?>(?:</p:cNvPr>)?)\\s*<p:cNvSpPr txBox="1"\\s*/>\\s*<p:nvPr\\s*(?:/>|></p:nvPr>)`)
  return xml.replace(re, '$1<p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr>')
}

function transitionXml(t) {
  if (t === 'slide-up') return '<p:transition spd="med"><p:push dir="u"/></p:transition>'
  if (t === 'slide-left') return '<p:transition spd="med"><p:push dir="l"/></p:transition>'
  if (t === 'slide-right') return '<p:transition spd="med"><p:push dir="r"/></p:transition>'
  if (t === 'slide-down') return '<p:transition spd="med"><p:push dir="d"/></p:transition>'
  if (t === 'none') return ''
  return '<p:transition spd="med"><p:fade/></p:transition>'
}

// clicks: [{step, spid, para?}] -> <p:timing>
function timingXml(clicks) {
  const steps = [...new Set(clicks.map(c => c.step))].sort((a, b) => a - b)
  let id = 3
  const textBuilds = new Set()
  const shapeBuilds = new Set()
  const pars = steps.map(step => {
    // merge consecutive paragraphs of the same shape into one range
    const targets = []
    for (const c of clicks.filter(c => c.step === step)) {
      const last = targets[targets.length - 1]
      if (c.para != null && last && last.spid === c.spid && last.end === c.para - 1) last.end = c.para
      else targets.push({ spid: c.spid, st: c.para, end: c.para })
    }
    const outer = id++
    const inner = id++
    const effects = targets.map((t, i) => {
      const eid = id++
      const sid = id++
      if (t.st != null) textBuilds.add(t.spid)
      else shapeBuilds.add(t.spid)
      const tgt = t.st != null
        ? `<p:spTgt spid="${t.spid}"><p:txEl><p:pRg st="${t.st}" end="${t.end}"/></p:txEl></p:spTgt>`
        : `<p:spTgt spid="${t.spid}"/>`
      return `<p:par><p:cTn id="${eid}" presetID="1" presetClass="entr" presetSubtype="0" fill="hold" grpId="0" nodeType="${i === 0 ? 'clickEffect' : 'withEffect'}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:set><p:cBhvr><p:cTn id="${sid}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn><p:tgtEl>${tgt}</p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set></p:childTnLst></p:cTn></p:par>`
    }).join('')
    return `<p:par><p:cTn id="${outer}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${inner}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${effects}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`
  }).join('')
  const bld = [
    ...[...textBuilds].map(s => `<p:bldP spid="${s}" grpId="0" build="p"/>`),
    ...[...shapeBuilds].filter(s => !textBuilds.has(s)).map(s => `<p:bldP spid="${s}" grpId="0"/>`),
  ].join('')
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${pars}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>${bld ? `<p:bldLst>${bld}</p:bldLst>` : ''}</p:timing>`
}

// bldP is only valid for shapes (p:sp), not pictures/tables
function isSpShape(xml, spid) {
  const i = xml.indexOf(`<p:cNvPr id="${spid}"`)
  if (i < 0) return false
  const before = xml.lastIndexOf('<p:', i - 1)
  const open = xml.slice(Math.max(xml.lastIndexOf('<p:sp>', i), xml.lastIndexOf('<p:pic>', i), xml.lastIndexOf('<p:graphicFrame>', i)), i)
  return open.startsWith('<p:sp>')
}

// Colour bullets (pptxgenjs can't): <a:buClr> must precede buSzPct/buFont/buChar inside <a:pPr>
function colorBullets(xml, color) {
  return xml.replace(/<a:pPr\b[^>]*>[\s\S]*?<\/a:pPr>/g, ppr => {
    if (!/<a:buChar char="(→|&#x2192;|&#8594;)"/i.test(ppr) || /<a:buClr>/.test(ppr)) return ppr
    return ppr.replace(/<a:bu(SzPct|Font|Char)\b/, m => `<a:buClr><a:srgbClr val="${color}"/></a:buClr>${m}`)
  })
}

async function postprocess(file, infos, opts = {}) {
  const zip = await JSZip.loadAsync(fs.readFileSync(file))
  let animated = 0
  for (let i = 0; i < infos.length; i++) {
    const path = `ppt/slides/slide${i + 1}.xml`
    let xml = await zip.file(path).async('string')
    const info = infos[i]
    if (info.titleName) xml = makeTitlePlaceholder(xml, info.titleName)
    if (opts.bulletColor) xml = colorBullets(xml, opts.bulletColor)

    let extra = transitionXml(info.transition)
    const hasTiming = xml.includes('<p:timing')
    if (info.clicks.length && !hasTiming) {
      const clicks = info.clicks.map(c => ({ ...c, spid: shapeId(xml, c.name) })).filter(c => c.spid)
      if (clicks.length) {
        let t = timingXml(clicks)
        // pictures/tables can't carry a bldP entry
        t = t.replace(/<p:bldP spid="(\d+)" grpId="0"\/>/g, (m, s) => (isSpShape(xml, s) ? m : ''))
        t = t.replace('<p:bldLst></p:bldLst>', '')
        extra += t
        animated++
      }
    }
    if (extra) {
      if (hasTiming) xml = xml.replace('<p:timing', `${transitionXml(info.transition)}<p:timing`)
      else if (xml.includes('<p:extLst>') && xml.lastIndexOf('<p:extLst>') > xml.indexOf('</p:cSld>')) {
        const at = xml.lastIndexOf('<p:extLst>')
        xml = xml.slice(0, at) + extra + xml.slice(at)
      } else xml = xml.replace('</p:sld>', `${extra}</p:sld>`)
    }
    zip.file(path, xml)
  }
  // pptxgenjs embeds an image once per use: point every relationship at one copy and drop the rest
  const crypto = require('crypto')
  const firstByHash = new Map()
  const rename = new Map()
  for (const p of Object.keys(zip.files).filter(p => p.startsWith('ppt/media/') && !zip.files[p].dir).sort()) {
    const hash = crypto.createHash('sha1').update(await zip.file(p).async('nodebuffer')).digest('hex')
    if (firstByHash.has(hash)) rename.set(p.slice('ppt/'.length), firstByHash.get(hash).slice('ppt/'.length))
    else firstByHash.set(hash, p)
  }
  if (rename.size) {
    for (const p of Object.keys(zip.files).filter(p => p.endsWith('.rels'))) {
      let rels = await zip.file(p).async('string')
      const before = rels
      rels = rels.replace(/Target="\.\.\/(media\/[^"]+)"/g, (m, t) => (rename.has(t) ? `Target="../${rename.get(t)}"` : m))
      if (rels !== before) zip.file(p, rels)
    }
    for (const dup of rename.keys()) zip.remove('ppt/' + dup)
  }

  // drop directory entries (they break opening/co-editing through OneDrive/SharePoint)
  for (const p of Object.keys(zip.files)) if (zip.files[p].dir) delete zip.files[p]
  fs.writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }))
  return { animated }
}

module.exports = { postprocess }
