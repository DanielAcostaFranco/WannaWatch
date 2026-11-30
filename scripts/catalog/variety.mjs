// Does the deck get stuck on one kind of movie? Simulates someone with varied taste who likes every
// superhero film the deck shows them (and passes on most other cards), then counts how much of the deck
// ends up being superhero films.
//   node scripts/catalog/variety.mjs              # superhero simulation
//   node scripts/catalog/variety.mjs --accuracy   # what the variety costs in accuracy (MovieLens, deck settings)
import fs from 'node:fs'
import path from 'node:path'
import { catalogItem, catalogMovie, decodeCatalog, ensureTaste, rankCatalog, useCatalog } from '../../src/catalog.js'
import { emptyTaste, observe, rank, ratingSignal } from '../../src/taste.js'
import { applySwipe, defaultState, setSeen } from '../../src/store.js'

const decoded = decodeCatalog(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../public/catalog/catalog-v2.json'), 'utf8')))
useCatalog(decoded)

const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s }
const unit = v => { const n = Math.sqrt(dot(v, v)); return v.map(x => x / n) }
// "Superhero-ness": closeness to the average of a few superhero films.
const seeds = [24428, 1726, 315635, 118340, 299536, 284054, 557, 271110].map(id => catalogItem(id)?.vector).filter(Boolean)
const centroid = unit(seeds[0].map((_, i) => seeds.reduce((s, v) => s + v[i], 0)))
export const isHero = movie => dot(catalogItem(movie.id).vector, centroid) > 0.55

export function simulate({ cards = 96, seed = 7, variety } = {}) {
  let s = seed
  const random = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const state = defaultState()
  ensureTaste(state)
  // Varied taste to start: a thriller, a drama, an animation, a musical, a comedy, and one superhero film.
  for (const id of [27205, 496243, 129, 313369, 120467, 1726]) setSeen(state, catalogMovie(id), 'seen-like')
  const shown = []
  while (shown.length < cards) {
    const recentIds = state.decided.slice(-20).map(key => Number(key.split(':')[1]))
    const queue = rankCatalog(state, { count: 12, recentIds, random, variety })
    for (const movie of queue) {
      if (shown.length >= cards) break
      shown.push(movie)
      applySwipe(state, movie, isHero(movie) ? 'seen-like' : random() < 0.2 ? 'want' : 'pass')
    }
  }
  return shown
}

// Accuracy with the deck's variety on: same MovieLens test as evaluate.mjs, ranked the way the deck ranks.
async function accuracy() {
  const { evaluate, loadUsers } = await import('./evaluate.mjs')
  const items = decoded.items
  const k = items[0].vector.length
  const users = loadUsers(new Set(items.map(it => it.id)))
  const top = new Set([...items].sort((a, b) => b.x[k + 1] - a.x[k + 1]).slice(0, 400).map(it => it.id))
  const tail = users.map(u => ({ ...u, future: u.future.filter(id => !top.has(id)) })).filter(u => u.future.length)
  const stars = r => Math.round(r)
  const model = options => history => {
    const taste = emptyTaste(k)
    for (const h of history) observe(taste, catalogItem(h.id).x, ratingSignal(stars(h.rating)))
    const seen = new Set(history.map(h => h.id))
    const anchors = history.filter(h => h.rating >= 4).slice(-60).map(h => catalogItem(h.id).vector)
    return rank(taste, items.filter(it => !seen.has(it.id)), { count: 20, explore: false, anchors, ...options }).map(it => it.id)
  }
  console.log(`${users.length} MovieLens people`)
  const configs = process.env.VARIETY_GRID ? JSON.parse(process.env.VARIETY_GRID).map(v => [JSON.stringify(v), { variety: v }]) : [
    ['No variety', { diversity: 0 }],
    ['Previous deck variety', { variety: { window: 8, pool: 60 } }],
    ['New deck variety', {}],
  ]
  for (const [name, options] of configs) {
    const m = model(options)
    const full = evaluate(m, users), cold = evaluate(m, users, { coldStart: 5 }), deep = evaluate(m, tail)
    console.log(`${name.padEnd(24)} ndcg@20 ${full.ndcg}  hit ${full.hit}  | after 5 ratings hit ${cold.hit}  | beyond blockbusters ndcg ${deep.ndcg} hit ${deep.hit}`)
  }
}

if (import.meta.url === `file://${process.argv[1]}` && process.argv.includes('--accuracy')) {
  await accuracy()
} else if (import.meta.url === `file://${process.argv[1]}`) {
  const runs = [7, 11, 23, 42, 99].map(seed => simulate({ seed }))
  const share = (list, from, to) => list.slice(from, to).filter(isHero).length / (to - from)
  const avg = f => (runs.reduce((sum, run) => sum + f(run), 0) / runs.length * 100).toFixed(0) + '%'
  const longestRun = run => { let best = 0, cur = 0; for (const m of run) { cur = isHero(m) ? cur + 1 : 0; best = Math.max(best, cur) }; return best }
  console.log(`Superhero share of the deck — cards 1-24: ${avg(r => share(r, 0, 24))}, 25-48: ${avg(r => share(r, 24, 48))}, 49-96: ${avg(r => share(r, 48, 96))}`)
  console.log(`Longest superhero streak (avg): ${(runs.reduce((s, r) => s + longestRun(r), 0) / runs.length).toFixed(1)}`)
  console.log('Cards 49-72 of one run:', runs[0].slice(48, 72).map(m => (isHero(m) ? '*' : '') + m.title).join(' | '))
}
