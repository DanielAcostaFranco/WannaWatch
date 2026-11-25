import { learnTaste, reactionSignal, starsSignal } from './catalog.js'
import { DISCOVER_TIPS, LIMITS } from './constants.js'
import { emptyModel, ratingSignal, signalFor, train } from './model.js'
import { actionWeight, learnGenres, movieKey, ratingDelta } from './recommendations.js'
import { snapshot } from './tmdb.js'

const STORAGE_KEY = 'wannawatch-v2'
const LEGACY_KEY = 'wannawatch-state'

export function defaultState() {
  return {
    version: 2,
    onboarded: false,
    onboardingStep: 'welcome',
    calibrated: 0,
    // genreMode: 'prefer' mixes in more favorites, 'only' shows nothing else. ratingMode: 'max' = up to maxRating, 'only' = exactly it.
    prefs: { language: null, genres: [], genreMode: 'prefer', excludedGenres: [], people: [], region: 'US', maxRating: null, ratingMode: 'max', services: [], includeFree: false, servicesOnly: false },
    tonightOptions: {},
    library: {},
    decided: [],
    genreWeights: {},
    model: emptyModel(),
    // Vector taste model (see taste.js / catalog.js); built once the catalog loads.
    taste: null,
    tastePending: [],
    tonightHistory: [],
    current: null,
    recentGenres: [],
    seed: Math.random(),
    tutorialSeen: false,
    tips: { seen: [], swipes: 0 },
    // Movies the user left the app to watch ("Watch on Netflix"); we ask how it was a few hours later.
    watchChecks: [],
    // Where each watchlist movie streams, cached for a day so the Watchlist can sort by "watch now".
    availabilityCache: {},
    seenMatches: [], // Watch Together matches already shown ("groupId:movieId")
    legacySavedTitles: [],
  }
}

// Synchronous key-value backend. Browser localStorage by default; the Expo app swaps in expo-sqlite's kv-store.
let backend = {
  getItem: key => globalThis.localStorage?.getItem(key) ?? null,
  setItem: (key, value) => globalThis.localStorage?.setItem(key, value),
  removeItem: key => globalThis.localStorage?.removeItem(key),
}
export function setStorage(adapter) { backend = adapter }

export const storage = {
  get(key) { try { return backend.getItem(key) ?? null } catch { return null } },
  set(key, value) { try { backend.setItem(key, value); return true } catch { return false } },
  remove(key) { try { backend.removeItem(key) } catch {} },
}

const renameGenre = name => (name === 'Sci-fi' ? 'Sci-Fi' : name)

// Converts the v1 prototype's saved state so existing users keep their taste profile.
export function migrateLegacy(old) {
  const state = defaultState()
  const prefs = old.preferences || {}
  state.prefs.genres = (prefs.genres || []).map(renameGenre).slice(0, LIMITS.genres)
  state.prefs.people = [
    ...(prefs.actors || []).map(name => ({ id: null, name, role: 'Actor' })),
    ...(prefs.directors || []).map(name => ({ id: null, name, role: 'Director' })),
  ].slice(0, LIMITS.people)
  if (prefs.region) state.prefs.region = prefs.region
  for (const [genre, weight] of Object.entries(old.genreWeights || {})) {
    if (genre && genre !== 'Movie') state.genreWeights[renameGenre(genre)] = weight
  }
  state.decided = (old.decidedKeys || []).filter(key => key.startsWith('tmdb:'))
  for (const [key, rating] of Object.entries(old.ratings || {})) {
    const id = Number(key.split(':')[1])
    if (key.startsWith('tmdb:') && id && rating >= 1 && rating <= 5) {
      state.library[key] = { movie: { id }, status: 'seen', reaction: null, rating, addedAt: Date.now(), updatedAt: Date.now() }
    }
  }
  state.legacySavedTitles = [...new Set(old.saved || [])]
  state.onboarded = Boolean(old.calibrated)
  state.onboardingStep = state.onboarded ? 'done' : 'welcome'
  state.tutorialSeen = Boolean(old.tutorialSeen)
  return state
}

export function normalize(raw) {
  const base = defaultState()
  const state = { ...base, ...raw, prefs: { ...base.prefs, ...(raw.prefs || {}) } }
  delete state.prefs.countries // removed setting
  if (!Array.isArray(state.prefs.excludedGenres)) state.prefs.excludedGenres = []
  if (!['prefer', 'only'].includes(state.prefs.genreMode)) state.prefs.genreMode = 'prefer'
  if (!['max', 'only'].includes(state.prefs.ratingMode)) state.prefs.ratingMode = 'max'
  if (!Array.isArray(state.prefs.services)) state.prefs.services = []
  if (typeof state.prefs.language !== 'string') state.prefs.language = null // null = follow the device
  state.prefs.includeFree = Boolean(state.prefs.includeFree)
  state.prefs.servicesOnly = Boolean(state.prefs.servicesOnly)
  if (!state.tonightOptions || typeof state.tonightOptions !== 'object') state.tonightOptions = {}
  if (!state.model || state.model.version !== base.model.version) {
    // New model format: rebuild it from everything the user has already rated or reacted to.
    state.model = emptyModel()
    retrainFromLibrary(state)
  }
  for (const key of ['decided', 'tonightHistory', 'recentGenres', 'legacySavedTitles', 'watchChecks', 'seenMatches', 'tastePending']) if (!Array.isArray(state[key])) state[key] = []
  const tips = state.tips && typeof state.tips === 'object' ? state.tips : {}
  state.tips = {
    seen: Array.isArray(tips.seen) ? tips.seen.filter(id => typeof id === 'string') : [],
    swipes: Number.isFinite(tips.swipes) && tips.swipes > 0 ? Math.floor(tips.swipes) : 0,
  }
  for (const key of ['library', 'genreWeights', 'availabilityCache']) if (!state[key] || typeof state[key] !== 'object') state[key] = {}
  return state
}

export function loadState() {
  const stored = storage.get(STORAGE_KEY)
  if (stored) {
    try { return normalize(JSON.parse(stored)) } catch {}
  }
  const legacy = storage.get(LEGACY_KEY)
  if (legacy) {
    try { return migrateLegacy(JSON.parse(legacy)) } catch {}
  }
  return defaultState()
}

export function persist(state) {
  // Keep the decided list bounded so storage never fills up after years of swiping.
  if (state.decided.length > 5000) state.decided = state.decided.slice(-5000)
  for (const key of Object.keys(state.availabilityCache)) if (state.library[key]?.status !== 'watchlist') delete state.availabilityCache[key]
  if (state.watchChecks.length > 20) state.watchChecks = state.watchChecks.slice(-20)
  if (state.tonightHistory.length > 200) state.tonightHistory = state.tonightHistory.slice(-200)
  storage.set(STORAGE_KEY, JSON.stringify(state))
}

export function clearStorage() {
  storage.remove(STORAGE_KEY)
  storage.remove(LEGACY_KEY)
}

// ---- Mutations. Each returns a description of what changed for sync + UI. ----

function entryFor(state, movie) {
  const key = movieKey(movie)
  const existing = state.library[key]
  const fresh = snapshot(movie)
  if (existing) {
    existing.movie = { ...existing.movie, ...Object.fromEntries(Object.entries(fresh).filter(([, value]) => value !== undefined && value !== '' && value !== 0)) }
    return existing
  }
  const entry = { movie: fresh, status: null, reaction: null, rating: null, addedAt: Date.now(), updatedAt: Date.now() }
  state.library[key] = entry
  return entry
}

function markDecided(state, movie) {
  const key = movieKey(movie)
  if (!state.decided.includes(key)) state.decided.push(key)
  if (movie.genres?.[0]) state.recentGenres = [...state.recentGenres, movie.genres[0]].slice(-6)
}

function pruneEntry(state, movie) {
  const key = movieKey(movie)
  const entry = state.library[key]
  if (entry && !entry.status && !entry.rating) delete state.library[key]
}

function setReaction(state, movie, reaction) {
  const entry = entryFor(state, movie)
  const previous = entry.reaction
  if (previous === reaction) return entry
  learnGenres(state, movie, actionWeight(reaction) - actionWeight(previous))
  const signal = signalFor(reaction)
  if (signal) train(state.model, movie, signal.label, signal.weight)
  learnTaste(state, movie, reactionSignal(reaction))
  entry.reaction = reaction
  entry.updatedAt = Date.now()
  return entry
}

// A swipe (or the equivalent button) on a deck card.
export function applySwipe(state, movie, action) {
  markDecided(state, movie)
  if (action === 'pass') {
    learnGenres(state, movie, actionWeight('pass'))
    const signal = signalFor('pass')
    train(state.model, movie, signal.label, signal.weight)
    learnTaste(state, movie, reactionSignal('pass'))
    pruneEntry(state, movie)
    return { type: 'pass', movie }
  }
  const entry = setReaction(state, movie, action)
  entry.status = action === 'want' ? 'watchlist' : 'seen'
  return { type: action, movie, entry }
}

export function setWatchlist(state, movie, on) {
  markDecided(state, movie)
  const entry = entryFor(state, movie)
  if (on) {
    if (entry.status !== 'watchlist') setReaction(state, movie, 'want')
    entry.status = 'watchlist'
  } else if (entry.status === 'watchlist') {
    entry.status = null
    if (entry.reaction === 'want') entry.reaction = null
  }
  entry.updatedAt = Date.now()
  pruneEntry(state, movie)
  return { type: on ? 'watchlist-add' : 'watchlist-remove', movie, entry }
}

export function setSeen(state, movie, reaction) {
  markDecided(state, movie)
  const entry = setReaction(state, movie, reaction)
  entry.status = 'seen'
  return { type: 'seen', movie, entry }
}

export function setRating(state, movie, rating) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return null
  markDecided(state, movie)
  const entry = entryFor(state, movie)
  const previous = entry.rating
  if (previous === rating) return null
  learnGenres(state, movie, ratingDelta(previous, rating))
  const signal = ratingSignal(rating)
  train(state.model, movie, signal.label, signal.weight)
  learnTaste(state, movie, starsSignal(rating))
  entry.rating = rating
  entry.status = 'seen'
  entry.updatedAt = Date.now()
  return { type: 'rating', movie, entry }
}

export function clearSeen(state, movie) {
  const entry = state.library[movieKey(movie)]
  if (!entry) return null
  learnGenres(state, movie, -actionWeight(entry.reaction) - ratingDelta(null, entry.rating))
  entry.status = null
  entry.reaction = null
  entry.rating = null
  pruneEntry(state, movie)
  return { type: 'seen-clear', movie }
}

export function togglePref(state, type, value, matches = (a, b) => a === b) {
  const list = state.prefs[type]
  const index = list.findIndex(item => matches(item, value))
  if (index >= 0) list.splice(index, 1)
  else if (list.length < LIMITS[type]) list.push(value)
  else return false
  return true
}

export const watchlistEntries = state => Object.values(state.library).filter(entry => entry.status === 'watchlist').sort((a, b) => b.updatedAt - a.updatedAt)
export const seenEntries = state => Object.values(state.library).filter(entry => entry.status === 'seen').sort((a, b) => b.updatedAt - a.updatedAt)
export const libraryEntry = (state, movie) => (movie ? state.library[movieKey(movie)] || null : null)

// ---- Tips ----

export const tipVisible = (state, id) => state.onboarded && !state.tips.seen.includes(id)

// The Discover popover to show now, or null. Only one at a time, in order.
export function nextDiscoverTip(state) {
  if (!state.onboarded || !state.tutorialSeen) return null
  const next = DISCOVER_TIPS.find(tip => !state.tips.seen.includes(tip.id))
  return next && state.tips.swipes >= next.after ? next : null
}

export function dismissTip(state, id) {
  if (!state.tips.seen.includes(id)) state.tips.seen.push(id)
  state.tips.swipes = 0
}

export function resetTips(state) {
  state.tips = { seen: [], swipes: 0 }
}

// ---- Learning + filters ----

// Replays saved reactions and ratings into a fresh model (used when the model format changes).
export function retrainFromLibrary(state) {
  const entries = Object.values(state.library || {}).filter(entry => entry.movie?.title).sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0))
  for (const entry of entries) {
    const reaction = signalFor(entry.reaction)
    if (reaction) train(state.model, entry.movie, reaction.label, reaction.weight)
    if (entry.rating) { const rated = ratingSignal(entry.rating); train(state.model, entry.movie, rated.label, rated.weight) }
  }
  return state.model
}

// A genre is a favorite, hidden, or neither — never both.
export function setGenreState(state, genre, next) {
  const prefs = state.prefs
  const inFavorites = prefs.genres.includes(genre)
  const inHidden = prefs.excludedGenres.includes(genre)
  if (next === 'favorite' && !inFavorites && prefs.genres.length >= LIMITS.genres) return false
  if (next === 'hidden' && !inHidden && prefs.excludedGenres.length >= LIMITS.excludedGenres) return false
  prefs.genres = prefs.genres.filter(item => item !== genre)
  prefs.excludedGenres = prefs.excludedGenres.filter(item => item !== genre)
  if (next === 'favorite') prefs.genres.push(genre)
  if (next === 'hidden') prefs.excludedGenres.push(genre)
  return true
}

export const genreState = (state, genre) => state.prefs.genres.includes(genre) ? 'favorite' : state.prefs.excludedGenres.includes(genre) ? 'hidden' : null

export function toggleService(state, service) {
  const list = state.prefs.services
  const index = list.findIndex(item => item.id === service.id)
  if (index >= 0) list.splice(index, 1)
  else list.push({ id: service.id, name: service.name, logo: service.logo || '' })
}

// ---- "How was it?" after watching ----

export const WATCH_CHECK = { delay: 2 * 60 * 60 * 1000, snooze: 20 * 60 * 60 * 1000, maxAsks: 2, expire: 14 * 24 * 60 * 60 * 1000 }

// Called when the user taps a "Watch on …" link. Restarts the clock if they open the same movie again.
export function startWatching(state, movie, now = Date.now()) {
  if (!movie?.id) return
  const key = movieKey(movie)
  state.watchChecks = state.watchChecks.filter(check => check.key !== key)
  state.watchChecks.push({ key, movie: snapshot(movie), at: now, asks: 0, askedAt: 0 })
}

// The movie to ask about now, or null: started at least 2 hours ago, not rated since, asked at most twice (a day apart).
export function dueWatchCheck(state, now = Date.now()) {
  if (!state.onboarded) return null
  state.watchChecks = state.watchChecks.filter(check => now - check.at < WATCH_CHECK.expire && check.asks < WATCH_CHECK.maxAsks && !state.library[check.key]?.rating)
  return [...state.watchChecks].reverse().find(check => now - check.at >= WATCH_CHECK.delay && (!check.asks || now - check.askedAt >= WATCH_CHECK.snooze)) || null
}

// answer: 1–5 stars (rated it, counts as seen), 'not-yet' (didn't watch, stop asking), or 'later' (ask once more tomorrow).
export function answerWatchCheck(state, movie, answer, now = Date.now()) {
  const key = movieKey(movie)
  const check = state.watchChecks.find(item => item.key === key)
  if (answer === 'later' && check) {
    check.asks += 1
    check.askedAt = now
    return null
  }
  state.watchChecks = state.watchChecks.filter(item => item.key !== key)
  if (typeof answer === 'number') return setRating(state, check?.movie?.title ? { ...check.movie, ...movie } : movie, answer)
  return null
}

// ---- Watchlist availability cache ----

export const AVAILABILITY_TTL = 24 * 60 * 60 * 1000

// Remembers where a movie streams (only the fields the Watchlist needs).
export function cacheAvailability(state, movie, now = Date.now()) {
  const providers = movie?.details?.providers
  if (!providers || !movie.details.region) return
  const stream = (providers.stream || []).map(({ id, name, logo, url, kind }) => ({ id, name, logo, url, kind }))
  state.availabilityCache[movieKey(movie)] = { region: movie.details.region, at: now, stream }
}

// The movie with cached streaming info attached, if it's fresh and for the current region.
export function withAvailability(state, movie, now = Date.now()) {
  if (movie?.details?.providers && movie.details.region === state.prefs.region) return movie
  const cached = state.availabilityCache[movieKey(movie)]
  if (!cached || cached.region !== state.prefs.region || now - cached.at > AVAILABILITY_TTL) return movie
  return { ...movie, details: { ...(movie.details || {}), region: cached.region, providers: { stream: cached.stream, rent: [], buy: [] }, cachedOnly: !movie.details } }
}

export const needsAvailability = (state, movie, now = Date.now()) => !withAvailability(state, movie, now).details?.providers
