import test from 'node:test'
import assert from 'node:assert/strict'
import { html, raw } from './lib/html.js'
import { diverseRank, isExcluded, movieKey, pickTonight, tasteScore } from './recommendations.js'
import { applySwipe, clearSeen, defaultState, migrateLegacy, normalize, setRating, setSeen, setWatchlist, togglePref, watchlistEntries } from './store.js'
import { discoveryLanes, mapMovie } from './tmdb.js'

const film = (id, extra = {}) => ({ id, title: `Film ${id}`, year: '2020', genres: ['Drama'], poster: '/p.jpg', voteAverage: 7, voteCount: 500, popularity: 20, ...extra })

test('swiped, saved and rated films never come back', () => {
  const state = defaultState()
  const a = film(1); const b = film(2); const c = film(3); const d = film(4)
  applySwipe(state, a, 'pass')
  applySwipe(state, b, 'want')
  setRating(state, c, 4)
  assert.equal(isExcluded(a, state), true)
  assert.equal(isExcluded(b, state), true)
  assert.equal(isExcluded(c, state), true)
  assert.equal(isExcluded(d, state), false)
  assert.equal(isExcluded({ ...d, poster: '' }, state), true, 'films without a poster are skipped')
  assert.equal(isExcluded({ ...d, adult: true }, state), true)
})

test('watchlist keeps full movie data so it survives reloads', () => {
  const state = defaultState()
  applySwipe(state, film(7, { title: 'Arrival' }), 'want')
  const restored = normalize(JSON.parse(JSON.stringify(state)))
  assert.deepEqual(watchlistEntries(restored).map(entry => entry.movie.title), ['Arrival'])
})

test('two different films with the same title stay separate', () => {
  const state = defaultState()
  setWatchlist(state, film(10, { title: 'Dune', year: '1984' }), true)
  setWatchlist(state, film(11, { title: 'Dune', year: '2021' }), true)
  assert.equal(watchlistEntries(state).length, 2)
  setWatchlist(state, film(10, { title: 'Dune', year: '1984' }), false)
  assert.deepEqual(watchlistEntries(state).map(entry => entry.movie.year), ['2021'])
})

test('removing from the watchlist keeps the film out of the deck', () => {
  const state = defaultState()
  const movie = film(5)
  setWatchlist(state, movie, true)
  setWatchlist(state, movie, false)
  assert.equal(state.library[movieKey(movie)], undefined)
  assert.equal(isExcluded(movie, state), true)
})

test('changing a star rating replaces its taste signal instead of stacking it', () => {
  const state = defaultState()
  const movie = film(8, { genres: ['Comedy'] })
  setRating(state, movie, 5)
  assert.equal(state.genreWeights.Comedy, 2)
  setRating(state, movie, 1)
  assert.equal(state.genreWeights.Comedy, -2)
  assert.equal(setRating(state, movie, 1), null, 'same rating is a no-op')
  assert.equal(setRating(state, movie, 9), null, 'invalid rating is ignored')
  assert.equal(state.genreWeights.Comedy, -2)
  clearSeen(state, movie)
  assert.equal(state.genreWeights.Comedy, 0)
})

test('switching a reaction undoes the previous genre signal', () => {
  const state = defaultState()
  const movie = film(9, { genres: ['Horror'] })
  setSeen(state, movie, 'seen-like')
  setSeen(state, movie, 'seen-dislike')
  assert.equal(state.genreWeights.Horror, -2)
})

test('preference lists respect their limits', () => {
  const state = defaultState()
  for (const genre of ['Drama', 'Comedy', 'Horror', 'Action', 'War', 'Music']) assert.equal(togglePref(state, 'genres', genre), true)
  assert.equal(togglePref(state, 'genres', 'Western'), false)
  assert.equal(togglePref(state, 'genres', 'Drama'), true)
  assert.equal(state.prefs.genres.includes('Drama'), false)
})

test('ranking mixes lead genres instead of stacking one', () => {
  const candidates = [
    film(1, { genres: ['Drama'], score: 90 }),
    film(2, { genres: ['Drama'], score: 88 }),
    film(3, { genres: ['Comedy'], score: 82 }),
  ]
  assert.deepEqual(diverseRank(candidates, movie => movie.score).map(movie => movie.id), [1, 3, 2])
})

test('a chosen genre outranks an otherwise identical film', () => {
  const state = defaultState()
  state.prefs.genres = ['Sci-Fi']
  const scifi = film(1, { genres: ['Sci-Fi'] })
  const western = film(2, { genres: ['Western'] })
  // +16 for the chosen genre always beats the at-most-12-point exploration noise.
  for (const seed of [0, 0.25, 0.5, 0.75, 0.99]) {
    state.seed = seed
    assert.ok(tasteScore(scifi, state) > tasteScore(western, state))
  }
})

test('tonight prefers something you can stream and skips previous picks', () => {
  const state = defaultState()
  const streamable = film(1, { details: { runtime: 110, providers: { stream: [{ name: 'Netflix' }], rent: [], buy: [] } } })
  const rentOnly = film(2, { voteAverage: 7.4, details: { runtime: 110, providers: { stream: [], rent: [{ name: 'Apple' }], buy: [] } } })
  assert.equal(pickTonight([rentOnly, streamable], state).id, 1)
  state.tonightHistory.push(movieKey(streamable))
  assert.equal(pickTonight([rentOnly, streamable], state).id, 2)
})

test('legacy prototype data is migrated', () => {
  const state = migrateLegacy({
    calibrated: true,
    preferences: { genres: ['Sci-fi', 'Drama'], countries: ['France', 'Atlantis'], actors: ['Emma Stone'], directors: [], region: 'MX' },
    ratings: { 'tmdb:42': 5, 'title:arrival:2016': 4 },
    decidedKeys: ['tmdb:42', 'title:past lives:2023'],
    saved: ['Arrival', 'Arrival'],
    genreWeights: { 'Sci-fi': 3, Movie: 1 },
  })
  assert.equal(state.onboarded, true)
  assert.deepEqual(state.prefs.genres, ['Sci-Fi', 'Drama'])
  assert.deepEqual(state.prefs.countries, ['FR'])
  assert.equal(state.prefs.region, 'MX')
  assert.deepEqual(state.prefs.people, [{ id: null, name: 'Emma Stone', role: 'Actor' }])
  assert.deepEqual(state.decided, ['tmdb:42'])
  assert.equal(state.library['tmdb:42'].rating, 5)
  assert.deepEqual(state.legacySavedTitles, ['Arrival'])
  assert.deepEqual(state.genreWeights, { 'Sci-Fi': 3 })
})

test('discovery honours the maximum rating and personal lanes', () => {
  const lanes = discoveryLanes({ genres: ['Drama'], countries: ['KR'], people: [{ id: 137427, name: 'Denis Villeneuve' }], maxRating: 'PG-13' })
  assert.deepEqual(lanes.map(lane => lane.id), ['popular', 'acclaimed', 'recent', 'genres', 'people', 'countries'])
  for (const lane of lanes) {
    assert.equal(lane.params['certification.lte'], 'PG-13')
    assert.ok(lane.params['primary_release_date.lte'], 'unreleased films are excluded')
  }
  assert.equal(lanes.find(lane => lane.id === 'genres').params.with_genres, '18')
  assert.equal(discoveryLanes({ genres: [], countries: [], people: [], maxRating: null })[0].params.certification_country, undefined)
})

test('TMDB results map to app movies', () => {
  const movie = mapMovie({ id: 1, title: 'Arrival', release_date: '2016-11-10', genre_ids: [878, 18, 9648, 12], poster_path: '/a.jpg', vote_average: 7.6 })
  assert.equal(movie.year, '2016')
  assert.deepEqual(movie.genres, ['Sci-Fi', 'Drama', 'Mystery'])
})

test('html template escapes untrusted text', () => {
  const title = '<img src=x onerror=alert(1)>"'
  assert.equal(String(html`<h2 title="${title}">${title}</h2>`), '<h2 title="&lt;img src=x onerror=alert(1)&gt;&quot;">&lt;img src=x onerror=alert(1)&gt;&quot;</h2>')
  assert.equal(String(html`<p>${raw('<b>ok</b>')}${[1, 2]}${false}${null}</p>`), '<p><b>ok</b>12</p>')
})
