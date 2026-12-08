// Loads a Slidev page file with Slidev's own parser.
import { parseSync } from '@slidev/parser/core'
import fs from 'fs'
export function loadPage(file) {
  return parseSync(fs.readFileSync(file, 'utf8'), file).slides
}
