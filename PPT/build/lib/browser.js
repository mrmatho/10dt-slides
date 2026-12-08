// Launches the Chromium build that Playwright has already installed on this machine.
const fs = require('fs')
const path = require('path')
const { chromium } = require('playwright-core')

function findChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright')
  if (fs.existsSync(root)) {
    const dirs = fs.readdirSync(root).filter(d => /^chromium-\d+$/.test(d)).sort().reverse()
    for (const d of dirs) {
      const exe = path.join(root, d, 'chrome-win', 'chrome.exe')
      if (fs.existsSync(exe)) return exe
    }
  }
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ]
  for (const c of candidates) if (fs.existsSync(c)) return c
  throw new Error('No Chromium found. Set CHROMIUM_PATH to a chrome.exe / msedge.exe.')
}

function launchBrowser() {
  return chromium.launch({ executablePath: findChromium() })
}

module.exports = { launchBrowser }
