// Step 2: compute movie vectors and write the compact catalog the apps download (public/catalog/).
//   node scripts/catalog/fetch.mjs && node scripts/catalog/build.mjs
import fs from 'node:fs'
import path from 'node:path'
import { buildVectors, loadCatalog } from './vectors.mjs'

export const VECTOR_SETTINGS = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'settings.json'), 'utf8'))

const movies = loadCatalog().filter(m => m.poster)
const started = Date.now()
const { vectors } = buildVectors(movies, VECTOR_SETTINGS)
const k = vectors[0].length
const bytes = new Int8Array(movies.length * k)
// Quantize to int8: plenty of precision for cosine similarity, 4x smaller than floats.
// Each row is scaled to use the full int8 range; the apps re-normalize to unit length when loading.
vectors.forEach((v, i) => {
  const scale = 127 / (Math.max(...Array.from(v, Math.abs)) || 1)
  for (let d = 0; d < k; d++) bytes[i * k + d] = Math.round(v[d] * scale)
})

const rows = movies.map(m => [
  m.id, m.title, m.year || 0, m.genres, m.poster, Math.round(m.vote * 10) / 10, m.votes, Math.round(m.popularity), m.lang, m.cert, m.runtime, m.backdrop,
])
// Bump with every rebuild that changes the vector space: the apps then rebuild each taste profile.
const CATALOG_VERSION = 2
const out = {
  version: CATALOG_VERSION,
  built: new Date().toISOString().slice(0, 10),
  k,
  settings: VECTOR_SETTINGS,
  movies: rows,
  vectors: Buffer.from(bytes.buffer).toString('base64'),
}
const dir = path.resolve(import.meta.dirname, '../../public/catalog')
fs.mkdirSync(dir, { recursive: true })
const file = path.join(dir, `catalog-v${CATALOG_VERSION}.json`)
fs.writeFileSync(file, JSON.stringify(out))
console.log(`${movies.length} movies · k=${k} · ${(fs.statSync(file).size / 1e6).toFixed(2)} MB · ${Math.round((Date.now() - started) / 1000)}s`)
