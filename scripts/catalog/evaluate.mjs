// Offline evaluation with real people's ratings (MovieLens "small", used only for measuring).
// For each person: the model sees their earlier ratings, then we check whether the movies they rated
// 4+ stars later show up in its top 20 out of the whole catalog.
//   node scripts/catalog/evaluate.mjs            # compare models
//   node scripts/catalog/evaluate.mjs --tune     # also grid-search vector/learner settings
//   node scripts/catalog/evaluate.mjs --compare  # current catalog vs the previous one (.cache/v1/ids.json)
import fs from 'node:fs'
import path from 'node:path'
import { buildVectors, loadCatalog } from './vectors.mjs'
import { emptyTaste, features, observe, rank, ratingSignal } from '../../src/taste.js'
import { defaultState, setRating } from '../../src/store.js'
import { tasteScore } from '../../src/recommendations.js'
import { GENRES } from '../../src/constants.js'

const ml = path.join(import.meta.dirname, '.cache', 'movielens', 'ml-latest-small')
const TOP = 20

const csv = file => fs.readFileSync(path.join(ml, file), 'utf8').trim().split('\n').slice(1).map(line => line.split(','))

export function loadUsers(catalogIds, { minRatings = 15 } = {}) {
  const tmdbOf = new Map(csv('links.csv').map(([movieId, , tmdbId]) => [movieId, Number(tmdbId)]))
  const byUser = new Map()
  for (const [user, movieId, rating, time] of csv('ratings.csv')) {
    const id = tmdbOf.get(movieId)
    if (!id || !catalogIds.has(id)) continue
    if (!byUser.has(user)) byUser.set(user, [])
    byUser.get(user).push({ id, rating: Number(rating), time: Number(time) })
  }
  const users = []
  for (const [user, list] of byUser) {
    if (list.length < minRatings) continue
    list.sort((a, b) => a.time - b.time || a.id - b.id)
    const cut = Math.floor(list.length * 0.7)
    const history = list.slice(0, cut)
    const future = list.slice(cut).filter(r => r.rating >= 4).map(r => r.id)
    if (future.length) users.push({ user, history, future })
  }
  return users
}

function metrics(rankedIds, future) {
  const truth = new Set(future)
  let hits = 0, dcg = 0
  rankedIds.slice(0, TOP).forEach((id, i) => { if (truth.has(id)) { hits++; dcg += 1 / Math.log2(i + 2) } })
  let idcg = 0
  for (let i = 0; i < Math.min(TOP, truth.size); i++) idcg += 1 / Math.log2(i + 2)
  return { recall: hits / Math.min(TOP, truth.size), ndcg: idcg ? dcg / idcg : 0, hit: hits > 0 ? 1 : 0 }
}

function average(list) {
  const out = { recall: 0, ndcg: 0, hit: 0 }
  for (const m of list) for (const k in out) out[k] += m[k]
  for (const k in out) out[k] = +(out[k] / list.length).toFixed(4)
  return out
}

const stars = rating => Math.max(1, Math.min(5, Math.round(rating)))

// ---- models

export function popularity(movies) {
  const order = [...movies].sort((a, b) => b.votes - a.votes).map(m => m.id)
  return (history) => { const seen = new Set(history.map(h => h.id)); return order.filter(id => !seen.has(id)).slice(0, TOP) }
}

// The app's current recommender: genre weights + feature logistic regression + tasteScore.
export function currentApp(movies) {
  const asAppMovie = m => {
    const genres = m.genres.map(g => GENRES[g]).filter(Boolean)
    return {
      id: m.id, title: m.title, year: String(m.year || ''), genres: genres.slice(0, 3), allGenres: genres, poster: m.poster || 'x',
      voteAverage: m.vote, voteCount: m.votes, popularity: m.popularity, language: m.lang,
      details: { runtime: m.runtime, countries: m.countries, cast: m.cast.map(id => ({ id })), directors: m.directors.map(id => ({ id })) },
    }
  }
  const appMovies = movies.map(asAppMovie)
  const byId = new Map(appMovies.map(m => [m.id, m]))
  return (history) => {
    const state = defaultState()
    state.seed = 0.5
    for (const h of history) setRating(state, byId.get(h.id), stars(h.rating))
    const seen = new Set(history.map(h => h.id))
    return appMovies.filter(m => !seen.has(m.id)).map(m => ({ id: m.id, s: tasteScore(m, state) }))
      .sort((a, b) => b.s - a.s).slice(0, TOP).map(x => x.id)
  }
}

// Like the app: people also pass on cards they're shown. We simulate that with a few random
// "passes" per rating, drawn from the catalog weighted toward well-known films (what a deck shows).
function vectorModel(movies, built, params, { passes = 0 } = {}) {
  const items = movies.map((m, i) => ({ id: m.id, vector: built.vectors[i], x: features(built.vectors[i], m) }))
  const byId = new Map(items.map(it => [it.id, it]))
  const k = built.vectors[0].length
  const shownPool = [...items].sort((a, b) => b.x[k + 1] - a.x[k + 1]).slice(0, 3000)
  return (history) => {
    const taste = emptyTaste(k, params)
    let seed = history.length * 7919
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (const h of history) {
      observe(taste, byId.get(h.id).x, ratingSignal(stars(h.rating)), params)
      for (let p = 0; p < passes; p++) observe(taste, shownPool[Math.floor(random() * shownPool.length)].x, { y: -1, c: 0.3 }, params)
    }
    const seen = new Set(history.map(h => h.id))
    return rank(taste, items.filter(it => !seen.has(it.id)), { count: TOP, explore: false, diversity: 0 }).map(it => it.id)
  }
}

// Neighbors baseline: average similarity to the movies the person rated 4+.
function neighbors(movies, built) {
  const items = movies.map((m, i) => ({ id: m.id, vector: built.vectors[i], votes: m.votes }))
  const byId = new Map(items.map(it => [it.id, it]))
  return (history) => {
    const liked = history.filter(h => h.rating >= 4).map(h => byId.get(h.id).vector)
    const seen = new Set(history.map(h => h.id))
    return items.filter(it => !seen.has(it.id)).map(it => {
      let s = 0
      for (const v of liked) { let d = 0; for (let i = 0; i < v.length; i++) d += v[i] * it.vector[i]; s += Math.max(0, d) ** 3 }
      return { id: it.id, s: s + 0.02 * Math.log10(it.votes + 1) }
    }).sort((a, b) => b.s - a.s).slice(0, TOP).map(x => x.id)
  }
}

export function evaluate(model, users, { coldStart = 0 } = {}) {
  return average(users.map(u => metrics(model(coldStart ? u.history.slice(0, coldStart) : u.history), u.future)))
}

// Previous catalog vs current one, on the same people and the same movies to predict (their later 4+ ratings
// anywhere in the current catalog). A film missing from a catalog can't be recommended or learned from by it,
// which is exactly what a person would experience.
function compareCatalogs(settings) {
  const current = loadCatalog()
  const previousIds = path.join(import.meta.dirname, '.cache', 'v1', 'ids.json')
  const previous = loadCatalog(undefined, previousIds)
  const users = loadUsers(new Set(current.map(m => m.id)))
  const top = new Set([...current].sort((a, b) => b.votes - a.votes).slice(0, 400).map(m => m.id))
  const tail = users.map(u => ({ ...u, future: u.future.filter(id => !top.has(id)) })).filter(u => u.future.length)
  console.log(`${users.length} MovieLens people`)
  for (const [name, movies] of [['Previous catalog', previous], ['Current catalog', current]]) {
    const ids = new Set(movies.map(m => m.id))
    const model = vectorModel(movies, buildVectors(movies, settings))
    const only = model2 => history => model2(history.filter(h => ids.has(h.id)))
    const m = only(model)
    const full = evaluate(m, users), cold = evaluate(m, users, { coldStart: 5 }), deep = evaluate(m, tail)
    console.log(`${(name + ` (${movies.length})`).padEnd(26)} ndcg@20 ${full.ndcg}  hit ${full.hit}  | after 5 ratings hit ${cold.hit}  | beyond blockbusters ndcg ${deep.ndcg} hit ${deep.hit}`)
  }
}

// ---- run
if (import.meta.url === `file://${process.argv[1]}` && process.argv.includes('--compare')) {
  compareCatalogs(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'settings.json'), 'utf8')))
} else if (import.meta.url === `file://${process.argv[1]}`) {
  const movies = loadCatalog()
  const users = loadUsers(new Set(movies.map(m => m.id)))
  console.log(`catalog ${movies.length} movies · ${users.length} MovieLens people`)
  const started = Date.now()
  const built = buildVectors(movies, JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'settings.json'), 'utf8')))
  console.log(`vectors in ${Math.round((Date.now() - started) / 1000)}s`)
  // "Beyond blockbusters": hits on movies outside the 400 most-voted only, so popularity can't fake results.
  const top = new Set([...movies].sort((a, b) => b.votes - a.votes).slice(0, 400).map(m => m.id))
  const tail = users.map(u => ({ ...u, future: u.future.filter(id => !top.has(id)) })).filter(u => u.future.length)
  const report = (name, model) => {
    const full = evaluate(model, users), cold = evaluate(model, users, { coldStart: 5 }), deep = evaluate(model, tail)
    console.log(`${name.padEnd(26)} ndcg@20 ${full.ndcg}  hit ${full.hit}  | after 5 ratings hit ${cold.hit}  | beyond blockbusters ndcg ${deep.ndcg} hit ${deep.hit}`)
    return full
  }
  report('Most popular', popularity(movies))
  report('Current app model', currentApp(movies))
  report('Neighbors on vectors', neighbors(movies, built))
  report('New: taste vectors', vectorModel(movies, built))

  if (process.argv.includes('--tune')) {
    const results = []
    for (const graph of [0.4, 0.6, 0.8]) for (const k of [48, 64, 96]) {
      const b = buildVectors(movies, { graph, k })
      for (const beta of [0.2, 0.35, 0.6]) for (const popularityPrior of [0.5, 1, 2]) for (const priorVar of [0.5, 1, 2]) {
        const params = { priorVar, beta, qualityPrior: 0.35, popularityPrior }
        const r = evaluate(vectorModel(movies, b, params), users)
        results.push({ graph, k, beta, popularityPrior, priorVar, ...r })
        console.log(JSON.stringify(results.at(-1)))
      }
    }
    results.sort((a, b) => b.ndcg - a.ndcg)
    console.log('best', results.slice(0, 5))
  }
}
