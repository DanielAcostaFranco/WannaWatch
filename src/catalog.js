// The movie catalog with taste vectors (built by scripts/catalog/build.mjs) and the per-person taste model
// that ranks it. Shared by the web app and the Expo app.
import { GENRES, LENGTH_ANY } from './constants.js'
import { blockedByFilters, moodFit, movieKey, passesGenreFilters } from './recommendations.js'
import { emptyTaste, features, meanScore, observe, rank, ratingSignal as tasteRating, SIGNALS, TASTE_PARAMS, TASTE_VERSION } from './taste.js'
import { ratingAllowed } from './tmdb.js'

export const CATALOG_FILE = 'catalog/catalog-v2.json'

let catalog = null
const readyListeners = new Set()
export const catalogReady = () => Boolean(catalog)
export const catalogSize = () => catalog?.items.length || 0
export function onCatalogReady(listener) { if (catalog) listener(); else readyListeners.add(listener) }

// ---- loading

function base64ToBytes(text) {
  if (typeof atob === 'function') { const bin = atob(text); const out = new Int8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) << 24 >> 24; return out }
  return new Int8Array(Buffer.from(text, 'base64'))
}

// Columns of each movie row in the file (kept compact: no overviews, which load with the details).
const COLUMNS = ['id', 'title', 'year', 'genres', 'poster', 'vote', 'votes', 'popularity', 'lang', 'cert', 'runtime', 'backdrop']

export function decodeCatalog(json) {
  const k = json.k
  const bytes = base64ToBytes(json.vectors)
  const items = json.movies.map((row, i) => {
    const raw = Object.fromEntries(COLUMNS.map((name, c) => [name, row[c]]))
    // One buffer per movie: the unit taste vector, then rating and audience size (see taste.features).
    // Sharing it keeps ~50,000 movies light enough for a phone.
    const x = new Float32Array(k + 2)
    const vector = x.subarray(0, k)
    let norm = 0
    for (let d = 0; d < k; d++) { vector[d] = bytes[i * k + d] / 127; norm += vector[d] ** 2 }
    norm = Math.sqrt(norm) || 1
    for (let d = 0; d < k; d++) vector[d] /= norm
    x[k] = (raw.vote ?? 6.5) - 6.5
    x[k + 1] = Math.log10((raw.votes ?? 100) + 1)
    const genres = (raw.genres || []).map(id => GENRES[id]).filter(Boolean)
    const movie = {
      id: raw.id, title: raw.title, year: raw.year ? String(raw.year) : '', releaseDate: '', genres: genres.slice(0, 3), allGenres: genres,
      overview: '', poster: raw.poster || '', backdrop: raw.backdrop || '', voteAverage: raw.vote || 0, voteCount: raw.votes || 0,
      popularity: raw.popularity || 0, adult: false, language: raw.lang || '', runtime: raw.runtime || 0,
    }
    return { id: raw.id, movie, cert: raw.cert || '', vector, x }
  })
  return { k, version: json.version, items, byId: new Map(items.map(item => [item.id, item])) }
}

export function useCatalog(decoded) {
  catalog = decoded
  releaseFloor = null
  releaseCount = 0
  for (const listener of readyListeners) listener()
  readyListeners.clear()
}

// read(url, name) can return the file's text from a local copy (the iPhone app keeps one, so the
// ~15 MB file is downloaded once per catalog version, not on every launch).
/** @param {string} [baseUrl] @param {((url: string, name: string) => Promise<string>) | null} [read] */
export async function loadCatalog(baseUrl = '', read = null) {
  if (catalog) return catalog
  const url = `${baseUrl.replace(/\/$/, '')}/${CATALOG_FILE}`
  let json
  if (read) json = JSON.parse(await read(url, CATALOG_FILE.split('/').pop()))
  else {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`Catalog ${response.status}`)
    json = await response.json()
  }
  useCatalog(decodeCatalog(json))
  return catalog
}

export const catalogItem = id => catalog?.byId.get(Number(id)) || null
export const catalogMovie = id => catalogItem(id)?.movie || null

// ---- learning

// Starts (or rebuilds) a person's taste model, replaying everything they've already told us.
export function ensureTaste(state) {
  if (!catalog) return null
  // A rebuilt catalog has a new vector space, so the profile is rebuilt from scratch (nothing is lost:
  // it's replayed from the person's reactions and ratings).
  if (state.taste?.version === TASTE_VERSION && state.taste.k === catalog.k && state.taste.catalog === catalog.version) return flushPending(state)
  state.taste = { ...emptyTaste(catalog.k), catalog: catalog.version }
  const entries = Object.values(state.library || {}).sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0))
  for (const entry of entries) {
    const item = catalogItem(entry.movie?.id)
    if (!item) continue
    if (entry.reaction && SIGNALS[entry.reaction]) observe(state.taste, item.x, SIGNALS[entry.reaction])
    if (entry.rating) observe(state.taste, item.x, tasteRating(entry.rating))
  }
  // Passes are only remembered as "decided"; replay the most recent ones as the weak signal they are.
  const kept = new Set(Object.keys(state.library || {}))
  for (const key of (state.decided || []).slice(-300)) {
    if (kept.has(key)) continue
    const item = catalogItem(key.split(':')[1])
    if (item) observe(state.taste, item.x, SIGNALS.pass)
  }
  state.tastePending = []
  return state.taste
}

function flushPending(state) {
  for (const { id, signal } of state.tastePending || []) {
    const item = catalogItem(id)
    if (item) observe(state.taste, item.x, signal)
  }
  state.tastePending = []
  return state.taste
}

// Called by the store on every swipe, reaction and rating. Queued if the catalog hasn't loaded yet.
export function learnTaste(state, movie, signal) {
  if (!movie?.id || !signal) return
  if (!catalog) {
    state.tastePending = [...(state.tastePending || []), { id: movie.id, signal }].slice(-300)
    return
  }
  ensureTaste(state)
  const item = catalogItem(movie.id)
  if (item) observe(state.taste, item.x, signal)
  else foldIn(state, movie, signal)
}
export const reactionSignal = reaction => SIGNALS[reaction] || null
export const starsSignal = stars => tasteRating(stars)

// A movie outside the catalog (a brand-new release, an obscure search result) still teaches something,
// through a stand-in vector (see standInVector).
function foldIn(state, movie, signal) {
  const vector = standInVector(movie)
  if (vector) observe(state.taste, features(vector, movie), { ...signal, c: signal.c * 0.5 })
}

// A vector for a film the catalog doesn't have. Best: the films TMDB says its fans also liked (neighbors),
// weighted by rank. Otherwise: catalog films with the same lead genre and decade.
function standInVector(movie, neighbors = []) {
  const k = catalog.k
  const sum = new Float64Array(k)
  let found = 0
  neighbors.forEach((id, rank) => {
    const item = catalog.byId.get(Number(id))
    if (!item || item.fresh) return
    const weight = 1 / (1 + 0.15 * rank)
    for (let d = 0; d < k; d++) sum[d] += weight * item.vector[d]
    found++
  })
  if (found < 3) {
    sum.fill(0)
    found = 0
    const genres = movie.allGenres || movie.genres || []
    if (!genres.length) return null
    const decade = Math.floor(Number(movie.year) / 10)
    for (const item of catalog.items) {
      if (found >= 40) break
      const g = item.movie.allGenres
      if (item.fresh || g[0] !== genres[0] || (decade && Math.floor(Number(item.movie.year) / 10) !== decade)) continue
      for (let d = 0; d < k; d++) sum[d] += item.vector[d]
      found++
    }
  }
  if (!found) return null
  let norm = 0
  for (let d = 0; d < k; d++) norm += sum[d] ** 2
  norm = Math.sqrt(norm) || 1
  return Float32Array.from(sum, v => v / norm)
}

// ---- new releases (between catalog rebuilds)
//
// Once a day the apps ask TMDB for recent popular films the catalog doesn't have yet, give each a stand-in
// vector from the films its fans also liked, and add them to the in-memory catalog: Discover and Tonight then
// rank them by taste like everything else. The next catalog rebuild gives them a full vector.

const RELEASES_KEY = 'wannawatch-releases-v1'
const RELEASE_REFRESH = 20 * 3600e3
const RELEASE_KEEP_DAYS = 150
let releaseCount = 0
let releaseFloor = null

export const isNewRelease = id => Boolean(catalogItem(id)?.fresh)
export const releasesAdded = () => releaseCount

// New films have few votes yet, which the popularity nudge would read as "obscure". These are popular by
// definition (TMDB's most popular recent releases), so they count as at least as well-known as a typical
// catalog film (75th percentile).
function votesFloor() {
  if (releaseFloor == null) {
    const values = catalog.items.filter(item => !item.fresh).map(item => item.x[catalog.k + 1]).sort((a, b) => a - b)
    releaseFloor = values[Math.floor(values.length * 0.75)] || 0
  }
  return releaseFloor
}

function addRelease({ movie, cert, neighbors }) {
  if (!catalog || !movie?.id || !movie.poster || catalog.byId.has(movie.id)) return false
  const vector = standInVector(movie, neighbors)
  if (!vector) return false
  const k = catalog.k
  const x = new Float32Array(k + 2)
  x.set(vector)
  // Early ratings are noisy: pull them toward 6.5 until there are a few hundred votes.
  const votes = movie.voteCount || 0
  x[k] = (votes * (movie.voteAverage || 6.5) + 200 * 6.5) / (votes + 200) - 6.5
  x[k + 1] = Math.max(Math.log10(votes + 1), votesFloor())
  const genres = movie.allGenres || movie.genres || []
  const item = { id: movie.id, movie: { ...movie, genres: genres.slice(0, 3), allGenres: genres, adult: false }, cert: cert || '', vector: x.subarray(0, k), x, fresh: true }
  catalog.items.push(item)
  catalog.byId.set(item.id, item)
  releaseCount++
  return true
}

/** @param {{ get: (key: string) => string | null }} storage */
function savedReleases(storage) {
  try { return JSON.parse(storage.get(RELEASES_KEY) || '') || { items: [] } } catch { return { items: [] } }
}

// Adds the releases fetched on earlier days (call once the catalog is loaded).
/** @param {{ get: (key: string) => string | null }} storage */
export function restoreReleases(storage) {
  if (!catalog) return 0
  let added = 0
  for (const entry of savedReleases(storage).items) if (addRelease(entry)) added++
  return added
}

const compactMovie = movie => ({
  id: movie.id, title: movie.title, year: movie.year, releaseDate: movie.releaseDate, genres: movie.genres, allGenres: movie.allGenres,
  poster: movie.poster, backdrop: movie.backdrop, voteAverage: movie.voteAverage, voteCount: movie.voteCount, popularity: movie.popularity,
  language: movie.language, runtime: movie.runtime || 0,
})

// Checks TMDB for new releases at most about once a day. list(region) → movies; signals(id) → { movie, cert, tvMovie, neighbors }.
// Returns how many films were added to the catalog.
/** @param {{ storage: { get: (key: string) => string | null, set: (key: string, value: string) => any }, region?: string, list: (region: string) => Promise<any[]>, signals: (id: number) => Promise<any>, now?: number }} options */
export async function refreshReleases({ storage, region = 'US', list, signals, now = Date.now() }) {
  if (!catalog) return 0
  const saved = savedReleases(storage)
  if (saved.region === region && now - (saved.checkedAt || 0) < RELEASE_REFRESH) return 0
  const known = new Set(saved.items.map(entry => entry.movie.id))
  const recent = await list(region)
  const todo = recent.filter(movie => !catalog.byId.has(movie.id) && !known.has(movie.id)).slice(0, 40)
  const fetched = []
  for (let i = 0; i < todo.length; i += 6) {
    const batch = await Promise.all(todo.slice(i, i + 6).map(movie => signals(movie.id).catch(() => null)))
    for (const entry of batch) {
      if (!entry || entry.tvMovie || (entry.movie.runtime && entry.movie.runtime < 60)) continue
      fetched.push({ movie: compactMovie(entry.movie), cert: entry.cert, neighbors: entry.neighbors.slice(0, 20) })
    }
  }
  const cutoff = new Date(now - RELEASE_KEEP_DAYS * 864e5).toISOString().slice(0, 10)
  // Films the catalog itself now has (after a rebuild) or that are no longer recent are dropped.
  const items = [...saved.items, ...fetched]
    .filter(entry => (!catalog.byId.has(entry.movie.id) || catalog.byId.get(entry.movie.id).fresh) && (entry.movie.releaseDate || '') >= cutoff)
    .slice(-300)
  storage.set(RELEASES_KEY, JSON.stringify({ region, checkedAt: now, items }))
  let added = 0
  for (const entry of fetched) if (addRelease(entry)) added++
  return added
}

// ---- recommending

// Films the person liked (loved, saved, or rated 4+), newest first: starting points for discovery cards.
function likedVectors(state, limit = 60) {
  const liked = Object.values(state.library || {})
    .filter(entry => entry.reaction === 'seen-like' || entry.status === 'watchlist' || entry.rating >= 4)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
  const vectors = []
  for (const entry of liked) {
    const vector = catalogItem(entry.movie?.id ?? entry.id)?.vector
    if (vector) vectors.push(vector)
    if (vectors.length >= limit) break
  }
  return vectors
}

// Next movies for the deck: the whole catalog ranked by this person's taste, with filters applied.
// bonus(movie) can add a small boost (e.g. available on my services).
/** @param {any} state @param {{ count?: number, excludeIds?: number[], recentIds?: number[], bonus?: (movie: any) => number, explore?: boolean, random?: () => number, variety?: any }} [options] */
export function rankCatalog(state, { count = 12, excludeIds = [], recentIds = [], bonus, explore = true, random, variety } = {}) {
  if (!catalog) return []
  ensureTaste(state)
  const prefs = state.prefs
  const skip = new Set([...(state.decided || []), ...Object.keys(state.library || {})])
  for (const id of excludeIds) skip.add(`tmdb:${id}`)
  const candidates = []
  for (const item of catalog.items) {
    const movie = item.movie
    if (!movie.poster || skip.has(movieKey(movie))) continue
    if (!passesGenreFilters(movie, prefs)) continue
    // The real rating is checked again once details load; this just avoids obviously wrong cards.
    if (prefs.maxRating && !ratingAllowed(item.cert, prefs.maxRating, { strict: true, mode: prefs.ratingMode })) continue
    candidates.push(bonus ? { ...item, bonus: bonus(movie) } : item)
  }
  const recent = recentIds.map(id => catalogItem(id)?.vector).filter(Boolean)
  return rank(state.taste, candidates, { count, explore, recent, random, anchors: likedVectors(state), ...(variety ? { variety } : {}) }).map(item => item.movie)
}

// Tonight's shortlist: the whole catalog filtered by length, mood and company (the catalog knows each
// movie's runtime and rating), ranked by the taste model. Watchlist movies compete with a small nudge, so
// one shows up when it's genuinely among the best fits for tonight, not just because it's saved.
// Returns { movies, scores, watchlist }: scores are taste points (for tonightPicks), watchlist the ids from it.
export const WATCHLIST_NUDGE = 0.05
/** @param {any} state @param {{ mood?: string | null, company?: string | null, maxMinutes?: number | null }} [options] */
export function tonightCandidates(state, { mood = null, company = null, maxMinutes = null } = {}, count = 18) {
  const result = { movies: [], scores: new Map(), watchlist: new Set() }
  if (!catalog) return result
  ensureTaste(state)
  const limit = maxMinutes == null || maxMinutes >= LENGTH_ANY ? Infinity : maxMinutes
  const prefs = state.prefs
  const history = new Set(state.tonightHistory || [])
  const fits = (movie, cert, runtime) => {
    if (runtime && runtime > limit) return false
    if (mood && moodFit(movie, mood) < 0) return false
    if (company === 'family') {
      if ((movie.allGenres || movie.genres || []).includes('Horror')) return false
      if (cert && !['G', 'PG', 'PG-13'].includes(cert)) return false
    }
    return true
  }
  // Prefer films that fit the mood, but keep the rest in reserve in case few do.
  const value = (movie, taste) => taste + (mood ? 0.04 * Math.min(2, moodFit(movie, mood)) : 0)
  const skip = new Set([...(state.decided || []), ...Object.keys(state.library || {})])
  const scored = []
  for (const item of catalog.items) {
    const movie = item.movie
    const key = movieKey(movie)
    if (!movie.poster || skip.has(key) || history.has(key) || movie.id === state.current?.id) continue
    if (!passesGenreFilters(movie, prefs) || !fits(movie, item.cert, movie.runtime)) continue
    if (prefs.maxRating && !ratingAllowed(item.cert, prefs.maxRating, { strict: true, mode: prefs.ratingMode })) continue
    const taste = meanScore(state.taste, item.x)
    scored.push({ movie, taste, value: value(movie, taste) })
  }
  scored.sort((a, b) => b.value - a.value)
  const fresh = scored.slice(0, count)
  const middle = fresh[Math.floor(fresh.length / 2)]
  const typical = middle ? middle.taste : 0
  // You already chose your watchlist films, so "how well-known is it" (the model's safety net while it's
  // still learning you) shouldn't hold them back: they're scored as if as well-known as a typical pick.
  const typicalVotes = middle ? catalogItem(middle.movie.id)?.x[catalog.k + 1] || 0 : 0
  for (const entry of Object.values(state.library || {})) {
    const saved = entry.movie
    if (entry.status !== 'watchlist' || !saved?.id || history.has(movieKey(saved))) continue
    const item = catalogItem(saved.id)
    const movie = { ...(item?.movie || {}), ...saved }
    if (blockedByFilters(movie, prefs) || !fits(movie, saved.details?.certification || item?.cert, saved.details?.runtime || item?.movie.runtime)) continue
    // Not in the catalog (a new release): treat it as a typical good match.
    let taste = typical
    if (item) {
      const x = Float64Array.from(item.x)
      x[catalog.k + 1] = Math.max(x[catalog.k + 1], typicalVotes)
      taste = meanScore(state.taste, x)
    }
    taste += WATCHLIST_NUDGE
    fresh.push({ movie: saved, taste, value: value(movie, taste) })
    result.watchlist.add(saved.id)
  }
  fresh.sort((a, b) => b.value - a.value)
  // Details are fetched for these, so keep the list short; watchlist films only make it if they rank.
  for (const { movie, taste } of fresh.slice(0, count)) {
    result.movies.push(movie)
    result.scores.set(movie.id, 100 * taste)
  }
  return result
}

// Movies most similar to one movie (for "more like this").
export function similarMovies(id, count = 10) {
  const base = catalogItem(id)
  if (!base) return []
  return catalog.items
    .filter(item => item.id !== base.id && item.movie.poster)
    .map(item => { let s = 0; for (let d = 0; d < catalog.k; d++) s += item.vector[d] * base.vector[d]; return { item, s } })
    .sort((a, b) => b.s - a.s).slice(0, count).map(x => x.item.movie)
}

// First-run "pick movies you love": well-known films that cover very different tastes.
// Greedy farthest-point selection over the most-voted films, so the grid isn't all blockbusters of one kind.
export function onboardingChoices(count = 36, { exclude = [] } = {}) {
  if (!catalog) return []
  const skip = new Set(exclude.map(Number))
  const pool = [...catalog.items].filter(item => !item.fresh && item.movie.poster && !skip.has(item.id) && item.movie.voteCount >= 3000)
    .sort((a, b) => b.movie.voteCount - a.movie.voteCount).slice(0, 900)
  if (!pool.length) return []
  const picked = [pool[0]]
  const closest = pool.map(item => similarity(item, pool[0]))
  while (picked.length < Math.min(count, pool.length)) {
    let best = -1, bestValue = -Infinity
    for (let i = 0; i < pool.length; i++) {
      if (picked.includes(pool[i])) continue
      // Far from everything picked so far, with a nudge toward better-known films.
      const value = -closest[i] + 0.15 * Math.log10(pool[i].movie.voteCount)
      if (value > bestValue) { bestValue = value; best = i }
    }
    picked.push(pool[best])
    for (let i = 0; i < pool.length; i++) closest[i] = Math.max(closest[i], similarity(pool[i], pool[best]))
  }
  return picked.map(item => item.movie)
}
const similarity = (a, b) => { let s = 0; for (let d = 0; d < a.vector.length; d++) s += a.vector[d] * b.vector[d]; return s }

export const tasteParams = TASTE_PARAMS

// ---- parents guide
// Per-film levels from 0 (none) to 10 (very strong) for bad language, drugs & alcohol, violence & gore,
// sex & nudity and sensitive themes. They're AI estimates (public/catalog/parents.json), kept in their own
// small file so they can grow without rebuilding the catalog. The last copy is kept for offline use.

export const PARENTS_FILE = 'catalog/parents.json'
export const PARENTS_CATEGORIES = ['language', 'drugs', 'violence', 'sex', 'themes']
const PARENTS_KEY = 'wannawatch-parents-v1'
let parents = null

function useParents(data) {
  if (!data?.films || typeof data.films !== 'object') return false
  parents = data.films
  return true
}

/** @param {string} [baseUrl] @param {{ get: (key: string) => any, set: (key: string, value: any) => void } | null} [storage] */
export async function loadParentsGuide(baseUrl = '', storage = null) {
  try { const saved = storage?.get(PARENTS_KEY); if (saved) useParents(JSON.parse(saved)) } catch {}
  try {
    // Hourly cache-buster: the file grows as more films get levels, so a cached copy shouldn't linger.
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/${PARENTS_FILE}?h=${Math.floor(Date.now() / 3600000)}`)
    if (!response.ok) return parentsCount()
    const data = await response.json()
    if (useParents(data)) { try { storage?.set(PARENTS_KEY, JSON.stringify(data)) } catch {} }
  } catch {}
  return parentsCount()
}

export const parentsCount = () => (parents ? Object.keys(parents).length : 0)

// { language, drugs, violence, sex, themes } or null when this film hasn't been rated yet.
export function parentsGuide(id) {
  const levels = parents?.[String(id)]
  if (!Array.isArray(levels) || levels.length < PARENTS_CATEGORIES.length) return null
  return Object.fromEntries(PARENTS_CATEGORIES.map((name, i) => [name, Math.max(0, Math.min(10, Math.round(Number(levels[i]) || 0)))]))
}
