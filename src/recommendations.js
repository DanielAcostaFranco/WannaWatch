import { predict } from './model.js'

export const movieKey = movie => `tmdb:${movie.id}`

const ACTION_WEIGHT = { 'seen-like': 2, want: 1.5, pass: -0.5, 'seen-dislike': -2 }
const clampWeight = value => Math.max(-5, Math.min(5, value))

// A film leaves the deck once the user has acted on it in any way (swipe, save, rating).
export function isExcluded(movie, state) {
  if (!movie || movie.adult || !movie.poster) return true
  const key = movieKey(movie)
  return state.decided.includes(key) || Boolean(state.library[key])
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
  const countryMatch = details?.countries?.some(country => prefs.countries.includes(country)) ? 12 : 0
  const quality = (movie.voteAverage || 0) * 2.2
  const confidence = Math.min(8, Math.log10((movie.voteCount || 0) + 1) * 2)
  const exploration = stableNoise(movieKey(movie), state.seed) * 12
  const modelWeight = Math.min(0.6, (state.model.samples || 0) / 40)
  const learned = modelWeight * (predict(state.model, movie) * 100 - 50)
  return learnedGenres + chosenGenres + peopleMatch + countryMatch + quality + confidence + exploration + learned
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
