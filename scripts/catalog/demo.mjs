// Sanity check: what would a new person see after picking a few movies they love?
//   node scripts/catalog/demo.mjs 129 372058 862
import fs from 'node:fs'
import path from 'node:path'
import { catalogMovie, decodeCatalog, ensureTaste, rankCatalog, useCatalog } from '../../src/catalog.js'
import { defaultState, setSeen } from '../../src/store.js'

useCatalog(decodeCatalog(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../public/catalog/catalog-v2.json'), 'utf8'))))
const state = defaultState()
ensureTaste(state)
const ids = process.argv.slice(2).map(Number)
for (const id of ids) setSeen(state, catalogMovie(id), 'seen-like')
console.log('Loved:', ids.map(id => catalogMovie(id)?.title).join(', '))
console.log('Top picks:', rankCatalog(state, { count: 12, explore: false }).map(m => m.title).join(' | '))
let s = 3
console.log('Deck (with exploration + variety):', rankCatalog(state, { count: 12, random: () => ((s = (s * 16807) % 2147483647) / 2147483647) }).map(m => m.title).join(' | '))
