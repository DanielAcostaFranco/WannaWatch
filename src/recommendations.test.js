import test from 'node:test'
import assert from 'node:assert/strict'
import { diverseRank, isExcluded, movieIdentity, movieTitleKey, pickTonight, sameMovie, setMovieRating, tonightFitScore } from './recommendations.js'

const film = { tmdbId: 42, title: 'Past Lives', year: '2023', genre: 'Romance · Drama' }
const emptyState = () => ({ decidedKeys: [], decided: [], saved: [], ratings: {}, exposures: {} })

test('rated and decided films are never offered again', () => {
  const rated = emptyState()
  rated.ratings[movieIdentity(film)] = 4
  assert.equal(isExcluded(film, rated), true)
  const demoRating = emptyState()
  demoRating.ratings[movieTitleKey(film)] = 5
  assert.equal(isExcluded(film, demoRating), true)

  const decided = emptyState()
  decided.decidedKeys.push(movieIdentity(film))
  assert.equal(isExcluded(film, decided), true)
})

test('a shown film rests for 30 days, including its demo or TMDB twin', () => {
  const now = Date.UTC(2026, 9, 21)
  const state = emptyState()
  state.exposures[movieTitleKey(film)] = now - 29 * 86400000
  assert.equal(isExcluded(film, state, now), true)
  assert.equal(isExcluded({ ...film, tmdbId: undefined }, state, now), true)
  assert.equal(isExcluded(film, state, now + 86400000), false)
})

test('same title and year deduplicate demo and TMDB results', () => {
  assert.equal(sameMovie(film, { title: 'Past Lives', year: '2023' }), true)
  assert.equal(sameMovie(film, { title: 'Past Lives', year: '2024' }), false)
})

test('ranking mixes genres even when one genre scores slightly higher', () => {
  const candidates = [
    { title: 'Drama A', genre: 'Drama', score: 90 },
    { title: 'Drama B', genre: 'Drama', score: 88 },
    { title: 'Comedy A', genre: 'Comedy', score: 82 }
  ]
  assert.deepEqual(diverseRank(candidates, movie => movie.score, [], 2).map(movie => movie.title), ['Drama A', 'Comedy A'])
})

test('tonight prefers a favorite genre over a slightly higher public rating', () => {
  const state = { ...emptyState(), preferences: { genres: ['Sci-fi'] }, genreWeights: {}, model: { samples: 0 } }
  const favorite = { title: 'Arrival', year: '2016', genre: 'Sci-fi', vote_average: 7.9, vote_count: 1000 }
  const popular = { title: 'Popular Drama', year: '2022', genre: 'Drama', vote_average: 8.5, vote_count: 2000 }
  const score = movie => tonightFitScore(movie, state)
  assert.equal(pickTonight([popular, favorite], state, null, score), favorite)
})

test('tonight uses learned taste and never repeats the visible or a previous pick', () => {
  const state = { ...emptyState(), preferences: {}, genreWeights: { Comedy: 4, Horror: -4 }, model: { samples: 0 }, tonightHistory: [] }
  const visible = { title: 'Current', year: '2020', genre: 'Comedy', vote_average: 8 }
  const liked = { title: 'Something Funny', year: '2021', genre: 'Comedy', vote_average: 7 }
  const disliked = { title: 'Scary Film', year: '2021', genre: 'Horror', vote_average: 9 }
  const score = movie => tonightFitScore(movie, state)
  assert.equal(pickTonight([visible, liked, disliked], state, visible, score), liked)
  state.tonightHistory.push(movieTitleKey(liked))
  assert.equal(pickTonight([visible, liked, disliked], state, visible, score), disliked)
})

test('tonight returns no pick when every candidate has already been rated', () => {
  const state = emptyState()
  state.ratings[movieIdentity(film)] = 5
  assert.equal(pickTonight([film], state, null, () => 100), null)
})

test('rating a movie changes taste without advancing the current card', () => {
  const state = { ...emptyState(), deckMovieKey: movieIdentity(film), ratingSignals: {}, genreWeights: {} }
  assert.equal(setMovieRating(state, film, 5), true)
  assert.equal(state.ratings[movieIdentity(film)], 5)
  assert.equal(state.genreWeights.Romance, 2)
  assert.equal(state.deckMovieKey, movieIdentity(film))
  assert.equal(state.decidedKeys.length, 0)
})

test('changing stars replaces the previous signal instead of accumulating it', () => {
  const state = { ...emptyState(), ratingSignals: {}, genreWeights: {} }
  setMovieRating(state, film, 5)
  setMovieRating(state, film, 1)
  assert.equal(state.genreWeights.Romance, -2)
  assert.equal(setMovieRating(state, film, 1), false)
  assert.equal(state.genreWeights.Romance, -2)
})

test('invalid star values leave the profile unchanged', () => {
  const state = emptyState()
  assert.equal(setMovieRating(state, film, 0), false)
  assert.deepEqual(state.ratings, {})
})
