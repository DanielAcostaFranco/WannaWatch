// Movie vectors: one row per movie mixing
//  - a "people who liked this also liked" graph (TMDB recommendations, built from real users' co-likes), and
//  - descriptive features (keywords, director, cast, writers, collection, language, country, decade, genres),
// compressed with randomized SVD. Similar-feeling movies end up close together (cosine similarity).
import fs from 'node:fs'
import path from 'node:path'
import { randomizedSVD, toCSR } from './linalg.mjs'

// A normal feature film: 60+ minutes (or unknown) and not a TV movie. fetch.mjs already asks TMDB for these;
// this also drops anything older in the cache that doesn't fit.
export const isFeatureFilm = m => (!m.runtime || m.runtime >= 60) && !(m.genres || []).includes(10770)

// The movies in the current catalog (.cache/ids.json), with their cached TMDB details.
export function loadCatalog(file = path.join(import.meta.dirname, '.cache', 'details.jsonl'), idsFile = path.join(path.dirname(file), 'ids.json')) {
  const wanted = fs.existsSync(idsFile) ? new Set(JSON.parse(fs.readFileSync(idsFile, 'utf8'))) : null
  const byId = new Map()
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue
    try { const m = JSON.parse(line); if (m.id && m.title && (!wanted || wanted.has(m.id)) && isFeatureFilm(m)) byId.set(m.id, m) } catch {}
  }
  return [...byId.values()]
}

export const DEFAULTS = { k: 64, graph: 0.6, similar: 0.25, shift: 0, iters: 3 }

export function buildVectors(movies, options = {}) {
  const opts = { ...DEFAULTS, ...options }
  const n = movies.length
  const index = new Map(movies.map((m, i) => [m.id, i]))

  // ---- graph block: PPMI of a symmetric, rank-weighted co-like graph
  const graph = Array.from({ length: n }, () => new Map())
  const add = (i, j, w) => { if (i === j) return; graph[i].set(j, (graph[i].get(j) || 0) + w); graph[j].set(i, (graph[j].get(i) || 0) + w) }
  movies.forEach((m, i) => {
    m.recommendations.forEach((id, r) => { const j = index.get(id); if (j !== undefined) add(i, j, 1 / Math.log2(r + 2)) })
    m.similar.forEach((id, r) => { const j = index.get(id); if (j !== undefined) add(i, j, opts.similar / Math.log2(r + 2)) })
  })
  const rowSum = graph.map(row => { let s = 0; for (const v of row.values()) s += v; return s })
  const total = rowSum.reduce((a, b) => a + b, 0) || 1
  const graphRows = graph.map((row, i) => {
    const out = new Map()
    for (const [j, v] of row) {
      const pmi = Math.log((v * total) / (rowSum[i] * rowSum[j])) - opts.shift
      if (pmi > 0) out.set(j, pmi)
    }
    return normalize(out)
  })

  // ---- content block: weighted TF-IDF over descriptive tokens
  const tokenRows = movies.map(m => {
    const t = new Map()
    const put = (key, w) => t.set(key, (t.get(key) || 0) + w)
    for (const g of m.genres) put(`g${g}`, 1)
    for (const k of m.keywords) put(`k${k}`, 1)
    for (const d of m.directors) put(`d${d}`, 2)
    m.cast.forEach((c, r) => put(`c${c}`, r < 3 ? 1.2 : 0.6))
    for (const w of m.writers) put(`w${w}`, 1)
    for (const c of m.composer) put(`m${c}`, 0.5)
    if (m.collection) put(`s${m.collection}`, 3)
    if (m.lang) put(`l${m.lang}`, 1)
    for (const c of m.countries.slice(0, 2)) put(`n${c}`, 0.5)
    if (m.year) put(`y${Math.floor(m.year / 10)}`, 1)
    return t
  })
  const df = new Map()
  for (const row of tokenRows) for (const key of row.keys()) df.set(key, (df.get(key) || 0) + 1)
  const vocab = new Map()
  for (const [key, count] of df) if (count >= 2) vocab.set(key, vocab.size)
  const contentRows = tokenRows.map(row => {
    const out = new Map()
    for (const [key, w] of row) {
      const col = vocab.get(key)
      if (col !== undefined) out.set(col, w * Math.log(n / df.get(key)))
    }
    return normalize(out)
  })

  // ---- combine, compress, normalize
  const rows = movies.map((_, i) => {
    const out = new Map()
    const hasGraph = graphRows[i].size > 0
    // Movies nobody co-likes yet rely fully on their description.
    const gw = hasGraph ? opts.graph : 0, cw = hasGraph ? 1 - opts.graph : 1
    for (const [j, v] of graphRows[i]) out.set(j, gw * v)
    for (const [j, v] of contentRows[i]) out.set(n + j, cw * v)
    return out
  })
  const A = toCSR(rows, n + vocab.size)
  const { embedding, sigma } = randomizedSVD(A, opts.k, { powerIters: opts.iters })
  const k = opts.k
  const vectors = movies.map((_, i) => {
    const v = embedding.slice(i * k, i * k + k)
    let norm = 0
    for (const x of v) norm += x * x
    norm = Math.sqrt(norm) || 1
    return Float32Array.from(v, x => x / norm)
  })
  return { vectors, index, sigma, vocabSize: vocab.size }
}

function normalize(map) {
  let s = 0
  for (const v of map.values()) s += v * v
  s = Math.sqrt(s)
  if (s) for (const [k, v] of map) map.set(k, v / s)
  return map
}

export const cosine = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s }
