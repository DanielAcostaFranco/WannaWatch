import { COUNTRIES, LIMITS } from './constants.js'
import { emptyModel, labelFor, train } from './model.js'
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
    prefs: { genres: [], countries: [], people: [], region: 'US', maxRating: null },
    library: {},
    decided: [],
    genreWeights: {},
    model: emptyModel(),
    tonightHistory: [],
    current: null,
    recentGenres: [],
    seed: Math.random(),
    tutorialSeen: false,
    legacySavedTitles: [],
  }
}

const storage = {
  get(key) { try { return globalThis.localStorage?.getItem(key) ?? null } catch { return null } },
  set(key, value) { try { globalThis.localStorage?.setItem(key, value); return true } catch { return false } },
  remove(key) { try { globalThis.localStorage?.removeItem(key) } catch {} },
}

const countryCodeByName = Object.fromEntries(Object.entries(COUNTRIES).map(([code, name]) => [name, code]))
const renameGenre = name => (name === 'Sci-fi' ? 'Sci-Fi' : name)

// Converts the v1 prototype's saved state so existing users keep their taste profile.
export function migrateLegacy(old) {
  const state = defaultState()
  const prefs = old.preferences || {}
  state.prefs.genres = (prefs.genres || []).map(renameGenre).slice(0, LIMITS.genres)
  state.prefs.countries = (prefs.countries || []).map(name => countryCodeByName[name]).filter(Boolean).slice(0, LIMITS.countries)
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
  if (!state.model || state.model.version !== base.model.version) state.model = emptyModel()
  for (const key of ['decided', 'tonightHistory', 'recentGenres', 'legacySavedTitles']) if (!Array.isArray(state[key])) state[key] = []
  for (const key of ['library', 'genreWeights']) if (!state[key] || typeof state[key] !== 'object') state[key] = {}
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
  train(state.model, movie, labelFor(reaction))
  entry.reaction = reaction
  entry.updatedAt = Date.now()
  return entry
}

// A swipe (or the equivalent button) on a deck card.
export function applySwipe(state, movie, action) {
  markDecided(state, movie)
  if (action === 'pass') {
    learnGenres(state, movie, actionWeight('pass'))
    train(state.model, movie, labelFor('pass'))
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
  if (rating >= 4 || rating <= 2) train(state.model, movie, rating >= 4 ? 1 : 0)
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
