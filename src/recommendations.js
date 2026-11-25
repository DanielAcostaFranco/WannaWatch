import { LENGTH_ANY, MOODS } from './constants.js'
import { t } from './i18n.js'
import { learnedTraits, predict } from './model.js'
import { ratingAllowed } from './tmdb.js'

export const movieKey = movie => `tmdb:${movie.id}`

const ACTION_WEIGHT = { 'seen-like': 2, want: 1.5, pass: -0.5, 'seen-dislike': -2 }
const clampWeight = value => Math.max(-5, Math.min(5, value))

// A film leaves the deck once the user has acted on it in any way (swipe, save, rating).
export function isExcluded(movie, state) {
  if (!movie || movie.adult || !movie.poster) return true
  const key = movieKey(movie)
  return state.decided.includes(key) || Boolean(state.library[key]) || blockedByFilters(movie, state.prefs)
}

// Hidden genres, content rating and "only my services": the filters every list respects.
export const blockedByFilters = (movie, prefs) => !passesGenreFilters(movie, prefs) || passesRatingFilter(movie, prefs) === false || passesServiceFilter(movie, prefs) === false

// Where this movie streams for *me*: on one of my services, or free (with ads) if I count free ones.
export function availability(movie, prefs = {}) {
  const stream = movie?.details?.providers?.stream || []
  const mine = new Set((prefs.services || []).map(service => service.id))
  return {
    mine: stream.find(item => mine.has(item.id)) || null,
    free: prefs.includeFree ? stream.find(item => item.kind === 'free' || item.kind === 'ads') || null : null,
  }
}

// "YouTube Free" → "YouTube", "Amazon Prime Video Free with Ads" → "Prime Video" for short labels.
export const serviceName = name => String(name || '').trim().replace(/\s+(free with ads|with ads|free|premium plus|premium|essential|standard)$/i, '').replace(/^amazon prime video/i, 'Prime Video')

export const servicesActive = (prefs = {}) => Boolean((prefs.services || []).length || prefs.includeFree)

// true / false once details are loaded; null while unknown. Only applies with "only what I can watch".
export function passesServiceFilter(movie, prefs = {}) {
  if (!prefs.servicesOnly || !servicesActive(prefs)) return true
  if (!movie?.details) return null
  const where = availability(movie, prefs)
  return Boolean(where.mine || where.free)
}

// true / false once the movie's real US rating is loaded; null while it's still unknown.
export function passesRatingFilter(movie, prefs = {}) {
  if (!prefs.maxRating) return true
  if (!movie?.details) return null
  return ratingAllowed(movie.details.certification, prefs.maxRating, { strict: true, mode: prefs.ratingMode })
}

// With a rating filter or "only what I can watch" on, a card is shown only once its details are checked.
export const needsDetailsCheck = (movie, prefs = {}) => Boolean(prefs.maxRating || (prefs.servicesOnly && servicesActive(prefs))) && !movie?.details
export const needsRatingCheck = needsDetailsCheck

// Hidden genres are never shown; in 'only' mode a film needs at least one favorite genre.
export function passesGenreFilters(movie, prefs = {}) {
  const genres = movie.allGenres || movie.genres || []
  if ((prefs.excludedGenres || []).some(genre => genres.includes(genre))) return false
  if (prefs.genreMode === 'only' && (prefs.genres || []).length && !genres.some(genre => prefs.genres.includes(genre))) return false
  return true
}

// What the model has learned beyond explicit choices, used to add adaptive Discover lanes.
export function learnedFocus(state) {
  const hidden = state.prefs.excludedGenres || []
  const people = learnedTraits(state.model, 'person', { limit: 5, min: 0.3 }).likes.map(item => Number(item.value)).filter(Boolean)
  const genres = Object.entries(state.genreWeights || {}).filter(([genre, weight]) => weight >= 2.5 && !hidden.includes(genre)).sort((a, b) => b[1] - a[1]).map(([genre]) => genre).slice(0, 3)
  return { people, genres }
}

function stableNoise(key, seed) {
  let hash = 0
  const text = `${key}:${seed}`
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0
  return Math.abs(hash % 1000) / 1000
}

// How well a movie fits this user's taste, roughly 0–100+.
export function tasteScore(movie, state) {
  const prefs = state.prefs
  const genres = movie.genres || []
  // Average (not sum) so films tagged with many genres don't automatically outrank focused ones.
  const learnedGenres = genres.length ? (genres.reduce((sum, genre) => sum + (state.genreWeights[genre] || 0), 0) / genres.length) * 8 : 0
  const chosenCount = genres.filter(genre => prefs.genres.includes(genre)).length
  const chosenGenres = chosenCount ? 16 + (chosenCount - 1) * 5 : 0
  const details = movie.details
  const peopleIds = new Set((prefs.people || []).map(person => person.id))
  const peopleMatch = details ? [...(details.cast || []).slice(0, 10), ...(details.directors || [])].filter(person => peopleIds.has(person.id)).length * 18 : 0
  const quality = (movie.voteAverage || 0) * 2.2
  const confidence = Math.min(8, Math.log10((movie.voteCount || 0) + 1) * 2)
  const exploration = stableNoise(movieKey(movie), state.seed) * 12
  // Trust the learned model more as evidence accumulates (up to 85% after ~60 signals).
  const modelWeight = Math.min(0.85, (state.model.samples || 0) / 70)
  // Something you can watch right now, at no extra cost, is a better recommendation.
  const where = details ? availability(movie, prefs) : null
  const serviceBonus = where?.mine ? 18 : where?.free ? 10 : 0
  const learned = modelWeight * (predict(state.model, movie) * 100 - 50)
  return learnedGenres + chosenGenres + peopleMatch + quality + confidence + exploration + learned + serviceBonus
}

// Greedy re-rank that penalises repeating the same lead genre back-to-back.
export function diverseRank(candidates, score, recentGenres = [], limit = candidates.length) {
  const scored = candidates.map(movie => ({ movie, score: score(movie) }))
  const selected = []
  while (scored.length && selected.length < limit) {
    const window = [...recentGenres.slice(-3), ...selected.slice(-3).map(movie => movie.genres?.[0])]
    let best = 0
    let bestValue = -Infinity
    scored.forEach((item, index) => {
      const repeats = window.filter(genre => genre && genre === item.movie.genres?.[0]).length
      const value = item.score - repeats * 12
      if (value > bestValue) { bestValue = value; best = index }
    })
    selected.push(scored.splice(best, 1)[0].movie)
  }
  return selected
}

// "Movie for tonight" favours strong taste fit, quality, and something you can actually stream.
export function tonightScore(movie, state) {
  const streamable = movie.details?.providers?.stream?.length ? 25 : 0
  const runtime = movie.details?.runtime || 0
  const reasonableLength = runtime && runtime <= 150 ? 6 : 0
  return tasteScore(movie, state) + streamable + reasonableLength
}

export function pickTonight(candidates, state) {
  return candidates
    .filter(movie => !isExcluded(movie, state) && !state.tonightHistory.includes(movieKey(movie)))
    .map(movie => ({ movie, score: tonightScore(movie, state) }))
    .sort((a, b) => b.score - a.score || a.movie.id - b.movie.id)[0]?.movie || null
}

export function learnGenres(state, movie, delta) {
  for (const genre of movie.genres || []) state.genreWeights[genre] = clampWeight((state.genreWeights[genre] || 0) + delta)
}

export const actionWeight = action => ACTION_WEIGHT[action] || 0

// Star ratings replace (not stack) their previous taste signal.
export function ratingDelta(previous, next) {
  const signal = value => (value ? value - 3 : 0)
  return signal(next) - signal(previous)
}

// "Up to PG-13", "PG-13 only", or "Any rating".
export function ratingSummary(prefs = {}) {
  if (!prefs.maxRating) return t('Any rating')
  return prefs.ratingMode === 'only' ? t('{rating} only', { rating: prefs.maxRating }) : t('Up to {rating}', { rating: prefs.maxRating })
}

// Plain-language summary of what the profile has learned, for the Profile screen.
export function tasteSummary(state) {
  const byWeight = Object.entries(state.genreWeights || {}).sort((a, b) => b[1] - a[1])
  const lovedGenres = byWeight.filter(([, w]) => w >= 2).map(([g]) => g).slice(0, 3)
  const avoidedGenres = byWeight.filter(([, w]) => w <= -2).map(([g]) => g).reverse().slice(0, 3)
  const eras = learnedTraits(state.model, 'era', { limit: 2, min: 0.3 })
  const lengths = learnedTraits(state.model, 'length', { limit: 1, min: 0.3 }).likes.map(item => ({ short: t('shorter films'), medium: t('mid-length films'), long: t('long epics') })[item.value]).filter(Boolean)
  return {
    likes: [...lovedGenres, ...eras.likes.map(item => t('{decade} movies', { decade: item.value })), ...lengths],
    dislikes: [...avoidedGenres, ...eras.dislikes.map(item => t('{decade} movies', { decade: item.value }))],
    signals: state.model.samples || 0,
  }
}

// ---- Tonight: three picks you can start right now, with optional mood / time / company refinements.

const formatMinutes = minutes => (minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ''}`)

// Sensible starting point from the clock: a late weeknight suggests something shorter.
// maxMinutes: null = any length.
export function defaultTonightOptions(now = new Date(), remembered = {}) {
  const lateWeeknight = now.getDay() >= 0 && now.getDay() <= 4 && now.getHours() >= 21
  return { mood: remembered.mood || null, company: remembered.company || null, maxMinutes: lateWeeknight ? 105 : null }
}

// How many of the mood's genres a film has; -1 if it has a genre that clashes with the mood.
export function moodFit(movie, mood) {
  if (!mood || !MOODS[mood]) return 0
  const genres = movie.allGenres || movie.genres || []
  if (genres.some(genre => (MOODS[mood].avoid || []).includes(genre))) return -1
  return genres.filter(genre => MOODS[mood].genres.includes(genre)).length
}

// candidates should have details loaded (runtime, providers, rating). Returns up to `count` picks.
export function tonightPicks(candidates, state, options = {}, count = 3) {
  const { mood = null, company = null } = options
  const maxMinutes = options.maxMinutes == null || options.maxMinutes >= LENGTH_ANY ? Infinity : options.maxMinutes
  const prefs = state.prefs
  // options.scores: taste points per movie id (from the catalog model). options.watchlist: ids of watchlist
  // movies allowed to compete (they'd otherwise be excluded as already in the library).
  const scores = options.scores || null
  const onList = movie => Boolean(options.watchlist?.has(movie.id)) && state.library[movieKey(movie)]?.status === 'watchlist'
  const pool = candidates.filter(movie => {
    if (!movie || state.tonightHistory.includes(movieKey(movie))) return false
    if (onList(movie) ? blockedByFilters(movie, prefs) : isExcluded(movie, state)) return false
    const runtime = movie.details?.runtime || 0
    if (runtime && runtime > maxMinutes) return false
    const genres = movie.allGenres || movie.genres || []
    if (company === 'family') {
      if (genres.includes('Horror')) return false
      const cert = movie.details?.certification
      if (cert && !['G', 'PG', 'PG-13'].includes(cert)) return false
    }
    return true
  })
  // With a mood chosen, stick to films that fit it whenever there are enough.
  // Clashing films are dropped outright; with enough fitting ones, only those are used.
  const compatible = mood ? pool.filter(movie => moodFit(movie, mood) >= 0) : pool
  const fitting = mood ? compatible.filter(movie => moodFit(movie, mood) > 0) : pool
  const base = fitting.length >= count ? fitting : compatible
  const scored = base.map(movie => {
    const where = availability(movie, prefs)
    const genres = movie.allGenres || movie.genres || []
    let score = (scores?.has(movie.id) ? scores.get(movie.id) + (movie.details?.providers?.stream?.length ? 25 : 0) : tonightScore(movie, state)) + moodFit(movie, mood) * 12 + (where.mine ? 30 : where.free ? 18 : 0)
    if (company === 'family' && genres.some(genre => ['Family', 'Animation'].includes(genre))) score += 15
    if (company === 'couple' && genres.some(genre => ['Romance', 'Comedy'].includes(genre))) score += 8
    return { movie, score, where }
  }).sort((a, b) => b.score - a.score || a.movie.id - b.movie.id)
  // Three different flavours rather than three of the same lead genre.
  const picks = []
  for (const item of scored) {
    if (picks.length >= count) break
    if (picks.some(pick => pick.movie.genres?.[0] === item.movie.genres?.[0])) continue
    picks.push(item)
  }
  for (const item of scored) { if (picks.length >= count) break; if (!picks.includes(item)) picks.push(item) }
  return picks.map(({ movie, where }) => {
    const reasons = []
    if (onList(movie)) reasons.push(t('On your watchlist'))
    if (where.mine) reasons.push(t('On {service}', { service: serviceName(where.mine.name) }))
    else if (where.free) reasons.push(t('Free on {service}', { service: serviceName(where.free.name) }))
    else if (movie.details?.providers?.stream?.length) reasons.push(t('Streaming on {service}', { service: serviceName(movie.details.providers.stream[0].name) }))
    if (movie.details?.runtime) reasons.push(formatMinutes(movie.details.runtime))
    if (mood && moodFit(movie, mood) > 0) reasons.push(MOODS[mood].label)
    return { movie, where, reasons }
  })
}

// ---- Watchlist ----

// Sorted for deciding: on your services first, then free, then streaming elsewhere, then the rest.
// Within each group, the best match for your taste comes first. Movies need details/cached providers for tiers.
export function rankWatchlist(movies, state) {
  return movies.map(movie => {
    const where = availability(movie, state.prefs)
    const stream = movie.details?.providers?.stream || []
    const known = Boolean(movie.details?.providers)
    const tier = where.mine ? 0 : where.free ? 1 : stream.length ? 2 : known ? 3 : 4
    return { movie, where, tier, elsewhere: !where.mine && !where.free ? stream[0] || null : null, score: tasteScore(movie, state) }
  }).sort((a, b) => a.tier - b.tier || b.score - a.score || a.movie.id - b.movie.id)
}

// "Pick one for me" from the watchlist: the best match among what you can watch right now.
export function pickFromWatchlist(movies, state, skipIds = []) {
  const ranked = rankWatchlist(movies, state).filter(item => !skipIds.includes(item.movie.id))
  if (!ranked.length) return null
  const best = ranked[0].tier
  const pool = ranked.filter(item => item.tier === best)
  // Mostly the top match, sometimes the runner-up, so repeated taps don't feel stuck.
  return (pool.length > 1 && Math.random() < 0.25 ? pool[1] : pool[0])
}

// ---- Watch Together ----

// Movies in a group that you and at least one friend want to see ("matches"), most shared first.
// group: { id, members: [{ id, name, me }], watchlists: [{ userId, movie }] }
export function groupMatches(group, state) {
  const mine = new Set(Object.values(state.library).filter(entry => entry.status === 'watchlist').map(entry => entry.movie.id))
  const names = new Map(group.members.map(member => [member.id, member.name]))
  const byMovie = new Map()
  for (const item of group.watchlists || []) {
    if (!names.has(item.userId)) continue
    const found = byMovie.get(item.movie.id) || { movie: state.library[movieKey(item.movie)]?.movie || item.movie, people: [] }
    if (!found.people.includes(names.get(item.userId))) found.people.push(names.get(item.userId))
    byMovie.set(item.movie.id, found)
  }
  const total = group.members.length
  return [...byMovie.values()]
    .filter(item => mine.has(item.movie.id))
    .map(item => ({ ...item, key: `${group.id}:${item.movie.id}`, count: item.people.length + 1, total, everyone: item.people.length + 1 >= total }))
    .sort((a, b) => b.count - a.count || tasteScore(b.movie, state) - tasteScore(a.movie, state) || a.movie.id - b.movie.id)
}

// Friends (across all groups) who also have this movie on their watchlist.
export function friendsWhoWant(movie, groups = []) {
  const people = new Set()
  for (const group of groups) {
    const names = new Map(group.members.filter(member => !member.me).map(member => [member.id, member.name]))
    for (const item of group.watchlists || []) if (item.movie.id === movie?.id && names.has(item.userId)) people.add(names.get(item.userId))
  }
  return [...people]
}
