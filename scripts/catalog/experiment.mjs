// Quick experiments on a subset of MovieLens people (for tuning; see evaluate.mjs for the full report).
import { buildVectors, loadCatalog } from './vectors.mjs'
import { currentApp, evaluate, loadUsers, popularity } from './evaluate.mjs'
import { emptyTaste, features, observe, rank, ratingSignal } from '../../src/taste.js'

const movies = loadCatalog()
const allUsers = loadUsers(new Set(movies.map(m => m.id)))
const users = allUsers.filter((_, i) => i % 3 === 0)
const stars = r => Math.max(1, Math.min(5, Math.round(r)))
const cache = new Map()
const vectorsFor = opts => { const key = JSON.stringify(opts); if (!cache.has(key)) cache.set(key, buildVectors(movies, opts)); return cache.get(key) }

export function model(built, params, { passes = 0, passPool = 'uniform' } = {}) {
  const items = movies.map((m, i) => ({ id: m.id, vector: built.vectors[i], x: features(built.vectors[i], m) }))
  const byId = new Map(items.map(it => [it.id, it]))
  const k = built.vectors[0].length
  const pool = passPool === 'uniform' ? items : [...items].sort((a, b) => b.x[k + 1] - a.x[k + 1]).slice(0, 3000)
  return history => {
    const taste = emptyTaste(k, params)
    let seed = history.length * 7919 + 1
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (const h of history) {
      observe(taste, byId.get(h.id).x, ratingSignal(stars(h.rating)), params)
      for (let p = 0; p < passes; p++) observe(taste, pool[Math.floor(random() * pool.length)].x, { y: -1, c: 0.3 }, params)
    }
    const seen = new Set(history.map(h => h.id))
    return rank(taste, items.filter(it => !seen.has(it.id)), { count: 20, explore: false, diversity: 0 }).map(it => it.id)
  }
}

// "Beyond blockbusters": only count hits on movies outside the 400 most-voted (popularity can't fake these).
const top = new Set([...movies].sort((a, b) => b.votes - a.votes).slice(0, 400).map(m => m.id))
const tailUsers = users.map(u => ({ ...u, future: u.future.filter(id => !top.has(id)) })).filter(u => u.future.length)
const line = (label, m) => {
  const r = evaluate(m, users), c = evaluate(m, users, { coldStart: 5 }), tl = evaluate(m, tailUsers), tc = evaluate(m, tailUsers, { coldStart: 5 })
  console.log(`${label.padEnd(34)} ndcg ${r.ndcg} hit ${r.hit} cold ${c.hit} | beyond-blockbusters ndcg ${tl.ndcg} hit ${tl.hit} cold ${tc.hit}`)
}
const run = (label, vecOpts, params, opts) => line(label, model(vectorsFor(vecOpts), params, opts))
const base = { k: 64, graph: 0.6, similar: 0.25, shift: 0, iters: 3 }
const P = { priorVar: 1, beta: 0.35, qualityPrior: 0.35, popularityPrior: 0.5 }
console.log(`${users.length} people`)
if (process.argv.includes('--baselines')) for (const [label, m] of [['Most popular', popularity(movies)], ['Current app', currentApp(movies)]]) line(label, m)
for (const [label, vec, params, opts] of JSON.parse(process.argv.find(a => a.startsWith('[[')) || '[]')) run(label, { ...base, ...vec }, { ...P, ...params }, opts)

// Profile-vector model: taste = weighted sum of liked vectors minus disliked ones, scored by similarity,
// plus a fixed popularity/quality nudge. tau sharpens similarity (only very similar films get a big boost).
export function profileModel(built, { neg = 0.5, pop = 0.05, quality = 0.03, tau = 1, near = 0, coldPop = 0, half = 5 } = {}) {
  const k = built.vectors[0].length
  const items = movies.map((m, i) => ({ id: m.id, v: built.vectors[i], pop: Math.log10(m.votes + 1), q: (m.vote - 6.5) }))
  const byId = new Map(items.map(it => [it.id, it]))
  return history => {
    const u = new Float64Array(k)
    const liked = []
    for (const h of history) {
      const s = ratingSignal(stars(h.rating))
      const w = s.y > 0 ? s.c : -neg * s.c
      const v = byId.get(h.id).v
      for (let d = 0; d < k; d++) u[d] += w * v[d]
      if (s.y > 0) liked.push({ v, c: s.c })
    }
    const norm = Math.hypot(...u) || 1
    const seen = new Set(history.map(h => h.id))
    return items.filter(it => !seen.has(it.id)).map(it => {
      let sim = 0
      for (let d = 0; d < k; d++) sim += u[d] * it.v[d]
      sim /= norm
      let nn = 0
      if (near) for (const l of liked) { let d2 = 0; for (let d = 0; d < k; d++) d2 += l.v[d] * it.v[d]; nn = Math.max(nn, d2) }
      const popW = pop + coldPop / (1 + history.length / half)
      return { id: it.id, s: Math.sign(sim) * Math.abs(sim) ** tau + near * nn + popW * it.pop + quality * it.q }
    }).sort((a, b) => b.s - a.s).slice(0, 20).map(x => x.id)
  }
}
if (process.argv.includes('--profile')) {
  const b = vectorsFor({ ...base, k: 128, graph: 0.4 })
  for (const opts of JSON.parse(process.argv.find(a => a.startsWith('[{')) || '[{}]')) line(`profile ${JSON.stringify(opts)}`, profileModel(b, opts))
}
