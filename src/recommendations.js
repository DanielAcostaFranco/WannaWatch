const normalizedTitle = movie => (movie.title || '').trim().toLocaleLowerCase('en').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

export const movieIdentity = movie => movie.tmdbId ? `tmdb:${movie.tmdbId}` : `title:${normalizedTitle(movie)}:${movie.year || ''}`

export const movieTitleKey = movie => `title:${normalizedTitle(movie)}:${movie.year || ''}`

export const sameMovie = (a, b) => Boolean(a && b) && (a.tmdbId && b.tmdbId && a.tmdbId === b.tmdbId || normalizedTitle(a) === normalizedTitle(b) && String(a.year || '') === String(b.year || ''))

export function isExcluded(movie, state, now = Date.now()) {
  const key = movieIdentity(movie)
  const title = normalizedTitle(movie)
  if (movie.adult || state.decidedKeys?.includes(key) || state.decidedKeys?.includes(`title:${title}`)) return true
  if (state.decided?.some(value => normalizedTitle({ title: value }) === title)) return true
  if (state.saved?.some(value => normalizedTitle({ title: value }) === title)) return true
  if (state.ratings?.[key] || state.ratings?.[movieTitleKey(movie)] || state.ratings?.[`title:${title}`]) return true
  const exposure = state.exposures?.[key] || state.exposures?.[movieTitleKey(movie)]
  return Boolean(exposure && now - exposure < 30 * 24 * 60 * 60 * 1000)
}

export function diverseRank(candidates, score, history = [], limit = candidates.length) {
  const selected = []
  const remaining = [...candidates]
  while (remaining.length && selected.length < limit) {
    let bestIndex = 0
    let bestScore = -Infinity
    remaining.forEach((movie, index) => {
      const genre = (movie.genre || '').split(' · ')[0]
      const recent = [...history.slice(-4), ...selected].filter(item => (item.genre || '').split(' · ')[0] === genre).length
      const value = score(movie) - recent * 15
      if (value > bestScore) { bestScore = value; bestIndex = index }
    })
    selected.push(remaining.splice(bestIndex, 1)[0])
  }
  return selected
}

export function tonightFitScore(movie, state, modelProbability = 0.5) {
  const preferences = state.preferences || {}
  const genres = (movie.genre || '').split(' · ').filter(Boolean)
  const favoriteGenres = genres.filter(genre => preferences.genres?.includes(genre)).length * 18
  const learnedGenres = genres.reduce((total, genre) => total + Math.max(-5, Math.min(5, state.genreWeights?.[genre] || 0)), 0) * 6
  const favoriteActors = (movie.actors || []).filter(actor => preferences.actors?.includes(actor)).length * 20
  const favoriteDirectors = (movie.directors || []).filter(director => preferences.directors?.includes(director)).length * 24
  const favoriteCountries = (movie.countries || []).some(country => preferences.countries?.includes(country)) ? 10 : 0
  const modelConfidence = Math.min(1, (state.model?.samples || 0) / 15)
  const learnedFit = (modelProbability - 0.5) * 60 * modelConfidence
  const quality = Number(movie.vote_average || movie.match / 10 || 0) * 2
  const voteConfidence = Math.min(6, Math.log10((movie.vote_count || 1) + 1) * 2)
  const streaming = (movie.providers || []).length ? 6 : 0
  return favoriteGenres + learnedGenres + favoriteActors + favoriteDirectors + favoriteCountries + learnedFit + quality + voteConfidence + streaming
}

export function pickTonight(candidates, state, visible, score, now = Date.now()) {
  const history = state.tonightHistory || []
  return candidates
    .filter(movie => !isExcluded(movie, state, now) && !sameMovie(movie, visible) && !history.includes(movieIdentity(movie)) && !history.includes(movieTitleKey(movie)))
    .sort((a, b) => score(b) - score(a) || movieTitleKey(a).localeCompare(movieTitleKey(b)))[0] || null
}

export function setMovieRating(state, movie, value) {
  if (!movie || !Number.isInteger(value) || value < 1 || value > 5) return false
  const key = movieIdentity(movie)
  state.ratings ||= {}
  if (state.ratings[key] === value) return false
  state.ratingSignals ||= {}
  state.genreWeights ||= {}
  const previousSignal = state.ratingSignals[key] || 0
  const nextSignal = value - 3
  state.ratings[key] = value
  state.ratingSignals[key] = nextSignal
  ;(movie.genre || '').split(' · ').filter(Boolean).forEach(genre => {
    state.genreWeights[genre] = Math.max(-5, Math.min(5, (state.genreWeights[genre] || 0) + nextSignal - previousSignal))
  })
  return true
}
