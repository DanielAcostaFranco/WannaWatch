import test from 'node:test'
import assert from 'node:assert/strict'
import { html, raw } from './lib/html.js'
import { availability, pickFromWatchlist, rankWatchlist, defaultTonightOptions, diverseRank, isExcluded, learnedFocus, needsRatingCheck, passesRatingFilter, tonightPicks, movieKey, pickTonight, tasteScore } from './recommendations.js'
import { predict } from './model.js'
import { cacheAvailability, needsAvailability, withAvailability, answerWatchCheck, applySwipe, clearSeen, defaultState, dueWatchCheck, startWatching, dismissTip, genreState, setGenreState, migrateLegacy, nextDiscoverTip, normalize, resetTips, setRating, setSeen, setWatchlist, tipVisible, togglePref, watchlistEntries } from './store.js'
import { discoveryLanes, filterParams, mapMovie, ratingAllowed, usCertificationFrom, verifyRatings } from './tmdb.js'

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
    preferences: { genres: ['Sci-fi', 'Drama'], actors: ['Emma Stone'], directors: [], region: 'MX' },
    ratings: { 'tmdb:42': 5, 'title:arrival:2016': 4 },
    decidedKeys: ['tmdb:42', 'title:past lives:2023'],
    saved: ['Arrival', 'Arrival'],
    genreWeights: { 'Sci-fi': 3, Movie: 1 },
  })
  assert.equal(state.onboarded, true)
  assert.deepEqual(state.prefs.genres, ['Sci-Fi', 'Drama'])
  assert.equal(state.prefs.region, 'MX')
  assert.deepEqual(state.prefs.people, [{ id: null, name: 'Emma Stone', role: 'Actor' }])
  assert.deepEqual(state.decided, ['tmdb:42'])
  assert.equal(state.library['tmdb:42'].rating, 5)
  assert.deepEqual(state.legacySavedTitles, ['Arrival'])
  assert.deepEqual(state.genreWeights, { 'Sci-Fi': 3 })
})

test('discovery honours the maximum rating and personal lanes', () => {
  const lanes = discoveryLanes({ genres: ['Drama'], people: [{ id: 137427, name: 'Denis Villeneuve' }], maxRating: 'PG-13' })
  assert.deepEqual(lanes.map(lane => lane.id), ['popular', 'acclaimed', 'recent', 'genres', 'people'])
  for (const lane of lanes) {
    assert.equal(lane.params['certification.lte'], 'PG-13')
    assert.ok(lane.params['primary_release_date.lte'], 'unreleased films are excluded')
  }
  assert.equal(lanes.find(lane => lane.id === 'genres').params.with_genres, '18')
  assert.equal(discoveryLanes({ genres: [], people: [], maxRating: null })[0].params.certification_country, undefined)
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

test('rating limit hides R and NC-17 but keeps films within the limit', () => {
  assert.equal(ratingAllowed('R', 'PG-13'), false)
  assert.equal(ratingAllowed('NC-17', 'PG-13'), false)
  assert.equal(ratingAllowed('PG-13', 'PG-13'), true)
  assert.equal(ratingAllowed('PG', 'PG-13'), true)
  assert.equal(ratingAllowed('R', null), true, 'no limit shows everything')
  assert.equal(ratingAllowed('', 'PG-13'), true, 'unrated films pass by default')
  assert.equal(ratingAllowed('', 'PG-13', { strict: true }), false)
})

test('normalize repairs missing or broken tip state', () => {
  assert.deepEqual(normalize({}).tips, { seen: [], swipes: 0 })
  assert.deepEqual(normalize({ tips: null }).tips, { seen: [], swipes: 0 })
  assert.deepEqual(normalize({ tips: { seen: ['undo', 7, null], swipes: -3 } }).tips, { seen: ['undo'], swipes: 0 })
  assert.deepEqual(normalize({ tips: { seen: ['search'], swipes: 4.7 } }).tips, { seen: ['search'], swipes: 4 })
})

test('Discover tips appear in order, each after enough swipes', () => {
  const state = defaultState()
  assert.equal(nextDiscoverTip(state), null, 'no tips during onboarding')
  state.onboarded = true
  assert.equal(nextDiscoverTip(state), null, 'waits for the swipe tutorial')
  state.tutorialSeen = true
  assert.equal(nextDiscoverTip(state).id, 'tap-card')
  dismissTip(state, 'tap-card')
  assert.equal(nextDiscoverTip(state), null)
  state.tips.swipes = 2
  assert.equal(nextDiscoverTip(state).id, 'undo')
  dismissTip(state, 'undo')
  state.tips.swipes = 2
  assert.equal(nextDiscoverTip(state), null)
  state.tips.swipes = 3
  assert.equal(nextDiscoverTip(state).id, 'tonight')
  dismissTip(state, 'tonight')
  state.tips.swipes = 50
  assert.equal(nextDiscoverTip(state), null, 'all seen')
  resetTips(state)
  assert.equal(nextDiscoverTip(state).id, 'tap-card')
})

test('inline tips show once after onboarding until dismissed', () => {
  const state = defaultState()
  assert.equal(tipVisible(state, 'search'), false)
  state.onboarded = true
  assert.equal(tipVisible(state, 'search'), true)
  dismissTip(state, 'search')
  dismissTip(state, 'search')
  assert.equal(tipVisible(state, 'search'), false)
  assert.deepEqual(state.tips.seen, ['search'])
})

test('rating filter: "up to" vs "only"', () => {
  assert.deepEqual(filterParams({ maxRating: 'PG-13', ratingMode: 'max' }), { certification_country: 'US', 'certification.lte': 'PG-13' })
  assert.deepEqual(filterParams({ maxRating: 'PG-13', ratingMode: 'only' }), { certification_country: 'US', certification: 'PG-13' })
  assert.equal(ratingAllowed('PG', 'PG-13', { mode: 'only' }), false)
  assert.equal(ratingAllowed('PG-13', 'PG-13', { mode: 'only' }), true)
  assert.equal(ratingAllowed('', 'PG-13', { mode: 'only' }), false, 'unrated never matches an exact rating')
  assert.equal(ratingAllowed('PG', 'PG-13', { mode: 'max' }), true)
})

test('hidden genres and "only these genres" filter TMDB queries and the deck', () => {
  const prefs = { genres: ['Comedy'], genreMode: 'only', excludedGenres: ['Horror', 'War'], people: [] }
  assert.deepEqual(filterParams(prefs), { without_genres: '27,10752', with_genres: '35' })
  const lanes = discoveryLanes(prefs)
  assert.ok(lanes.every(lane => lane.params.without_genres === '27,10752' && lane.params.with_genres === '35'))
  assert.equal(lanes.some(lane => lane.id === 'genres'), false, 'no separate favorites lane in only mode')

  const state = defaultState()
  state.prefs = { ...state.prefs, ...prefs }
  assert.equal(isExcluded(film(1, { genres: ['Comedy'], allGenres: ['Comedy', 'Romance', 'Drama', 'Horror'] }), state), true, 'a hidden 4th genre still hides it')
  assert.equal(isExcluded(film(2, { genres: ['Drama'] }), state), true, 'not a favorite in only mode')
  assert.equal(isExcluded(film(3, { genres: ['Comedy', 'Drama'] }), state), false)
  state.prefs.genreMode = 'prefer'
  assert.equal(isExcluded(film(2, { genres: ['Drama'] }), state), false, 'prefer mode allows other genres')
})

test('a genre is either a favorite or hidden, never both', () => {
  const state = defaultState()
  setGenreState(state, 'Horror', 'favorite')
  setGenreState(state, 'Horror', 'hidden')
  assert.equal(genreState(state, 'Horror'), 'hidden')
  assert.deepEqual(state.prefs.genres, [])
  setGenreState(state, 'Horror', null)
  assert.equal(genreState(state, 'Horror'), null)
})

test('the model learns a liked director and ranks their next film higher', () => {
  const state = defaultState()
  const director = { id: 525, name: 'Christopher Nolan' }
  const withDetails = (id, people) => film(id, { genres: ['Drama'], details: { runtime: 130, countries: ['US'], cast: [], directors: people } })
  setSeen(state, withDetails(10, [director]), 'seen-like')
  setRating(state, withDetails(11, [director]), 5)
  const nolan = withDetails(12, [director])
  const other = withDetails(13, [{ id: 999, name: 'Someone Else' }])
  assert.ok(predict(state.model, nolan) > predict(state.model, other))
  assert.deepEqual(learnedFocus(state).people, [525])
})

test('star ratings are graded: 3 stars teaches less than 5 stars', () => {
  const five = defaultState(); const three = defaultState()
  const movie = film(20, { genres: ['Western'] })
  setRating(five, movie, 5)
  setRating(three, movie, 3)
  assert.ok(five.model.weights['genre:Western'] > three.model.weights['genre:Western'])
})

test('upgrading the model format retrains it from saved ratings', () => {
  const state = defaultState()
  setRating(state, film(30, { genres: ['Comedy'], year: '1994' }), 5)
  const old = JSON.parse(JSON.stringify(state))
  old.model = { version: 3, weights: {}, bias: 0, samples: 0 }
  const upgraded = normalize(old)
  assert.equal(upgraded.model.version, 4)
  assert.ok(upgraded.model.samples > 0)
  assert.ok(upgraded.model.weights['era:1990s'] > 0)
})

test('a movie\'s rating is its strictest real US rating, and NR counts as unknown', () => {
  const us = list => ({ results: [{ iso_3166_1: 'US', release_dates: list.map(certification => ({ certification })) }] })
  assert.equal(usCertificationFrom(us(['PG', 'PG-13'])), 'PG-13', 'Spider-Man: TV cut PG, theatrical PG-13')
  assert.equal(usCertificationFrom(us(['NR', 'PG-13'])), 'PG-13', 'Casino Royale')
  assert.equal(usCertificationFrom(us(['NR', 'NR'])), '', '9 Songs is not "below G"')
  assert.equal(usCertificationFrom(us(['', 'PG'])), 'PG')
})

test('with a rating filter, cards wait for their real rating and fail if it is too high', () => {
  const state = defaultState()
  state.prefs.maxRating = 'PG'
  const unknown = film(40)
  assert.equal(needsRatingCheck(unknown, state.prefs), true)
  assert.equal(passesRatingFilter(unknown, state.prefs), null)
  assert.equal(isExcluded(film(41, { details: { certification: 'PG-13' } }), state), true)
  assert.equal(isExcluded(film(42, { details: { certification: '' } }), state), true, 'unrated is hidden when a rating is chosen')
  assert.equal(isExcluded(film(43, { details: { certification: 'G' } }), state), false)
  state.prefs.maxRating = null
  assert.equal(needsRatingCheck(unknown, state.prefs), false, 'no filter: nothing to wait for')
})

test('search and trending results are re-checked against the real rating', async () => {
  const movies = [film(1), film(2), film(3)]
  const certs = { 1: 'PG', 2: 'PG-13', 3: '' }
  const kept = await verifyRatings(movies, { maxRating: 'PG', ratingMode: 'max' }, movie => certs[movie.id])
  assert.deepEqual(kept.map(movie => movie.id), [1])
  assert.equal((await verifyRatings(movies, { maxRating: null }, () => 'R')).length, 3)
})

const netflix = { id: 8, name: 'Netflix', kind: 'subscription' }
const tubi = { id: 73, name: 'Tubi TV', kind: 'ads' }
const onService = (id, stream, extra = {}) => film(id, { details: { runtime: 100, certification: 'PG-13', providers: { stream, rent: [], buy: [] } }, ...extra })

test('My Services: filters, lanes and what counts as "can watch now"', () => {
  const prefs = { genres: [], people: [], region: 'MX', services: [{ id: 8, name: 'Netflix' }, { id: 337, name: 'Disney Plus' }], includeFree: true, servicesOnly: false }
  const lanes = discoveryLanes(prefs)
  assert.equal(lanes.find(lane => lane.id === 'my-services').params.with_watch_providers, '8|337')
  assert.equal(lanes.find(lane => lane.id === 'free').params.with_watch_monetization_types, 'free|ads')
  assert.deepEqual(filterParams({ ...prefs, servicesOnly: true }), { watch_region: 'MX', with_watch_providers: '8|337' })
  assert.deepEqual(filterParams({ region: 'US', services: [], includeFree: true, servicesOnly: true }), { watch_region: 'US', with_watch_monetization_types: 'free|ads' })

  assert.equal(availability(onService(1, [netflix]), prefs).mine.name, 'Netflix')
  assert.equal(availability(onService(2, [tubi]), prefs).free.name, 'Tubi TV')
  assert.equal(availability(onService(2, [tubi]), { ...prefs, includeFree: false }).free, null)

  const state = defaultState()
  state.prefs = { ...state.prefs, ...prefs, servicesOnly: true, includeFree: false }
  assert.equal(isExcluded(onService(3, [tubi]), state), true, 'only my subscriptions')
  assert.equal(isExcluded(onService(4, [netflix]), state), false)
  assert.equal(needsRatingCheck(film(5), state.prefs), true, 'wait for availability before showing')
})

test('Tonight gives three different picks, preferring what I can watch now', () => {
  const state = defaultState()
  state.prefs.services = [{ id: 8, name: 'Netflix' }]
  const candidates = [
    onService(1, [], { genres: ['Drama'], voteAverage: 8.5 }),
    onService(2, [netflix], { genres: ['Comedy'] }),
    onService(3, [netflix], { genres: ['Comedy'] }),
    onService(4, [netflix], { genres: ['Action'] }),
    onService(5, [netflix], { genres: ['Drama'] }),
  ]
  const picks = tonightPicks(candidates, state)
  assert.equal(picks.length, 3)
  assert.ok(picks.every(pick => pick.where.mine), 'all on my service')
  assert.equal(new Set(picks.map(pick => pick.movie.genres[0])).size, 3, 'three different lead genres')
  assert.deepEqual(picks[0].reasons.slice(0, 2), ['On Netflix', '1h 40m'])
})

test('Tonight chips: time, mood and family filters', () => {
  const state = defaultState()
  const long = film(1, { genres: ['Comedy'], details: { runtime: 170, certification: 'PG', providers: { stream: [], rent: [], buy: [] } } })
  const comedy = film(2, { genres: ['Comedy'], details: { runtime: 95, certification: 'PG', providers: { stream: [], rent: [], buy: [] } } })
  const horror = film(3, { genres: ['Horror'], details: { runtime: 95, certification: 'R', providers: { stream: [], rent: [], buy: [] } } })
  const drama = film(4, { genres: ['Drama'], details: { runtime: 95, certification: 'PG-13', providers: { stream: [], rent: [], buy: [] } } })
  assert.deepEqual(tonightPicks([long, comedy], state, { maxMinutes: 105 }).map(p => p.movie.id), [2])
  assert.equal(tonightPicks([long, comedy], state, { maxMinutes: null }).length, 2, 'slider at the far right: any length')
  assert.deepEqual(tonightPicks([comedy, horror, drama], state, { company: 'family' }).map(p => p.movie.id).sort(), [2, 4])
  assert.equal(tonightPicks([drama, comedy, horror], state, { mood: 'laugh' }, 1)[0].movie.id, 2)
})

test('Tonight: watchlist movies compete when allowed, and still respect the length', () => {
  const state = defaultState()
  const details = runtime => ({ runtime, certification: 'PG', providers: { stream: [], rent: [], buy: [] } })
  const saved = film(1, { genres: ['Drama'], details: details(100) })
  const savedLong = film(2, { genres: ['Comedy'], details: details(160) })
  const other = film(3, { genres: ['Action'], details: details(95) })
  state.library['tmdb:1'] = { movie: saved, status: 'watchlist' }
  state.library['tmdb:2'] = { movie: savedLong, status: 'watchlist' }
  const scores = new Map([[1, 60], [2, 70], [3, 50]])
  const watchlist = new Set([1, 2])
  assert.deepEqual(tonightPicks([saved, other], state, {}).map(p => p.movie.id), [3], 'without the flag, library movies stay out')
  const picks = tonightPicks([saved, savedLong, other], state, { maxMinutes: 105, scores, watchlist })
  assert.deepEqual(picks.map(p => p.movie.id), [1, 3])
  assert.equal(picks[0].reasons[0], 'On your watchlist')
})

test('Tonight starts shorter on a late weeknight and remembers your chips', () => {
  assert.equal(defaultTonightOptions(new Date(2026, 10, 24, 22, 30)).maxMinutes, 105, 'Tuesday 10:30pm')
  assert.equal(defaultTonightOptions(new Date(2026, 10, 28, 16, 0)).maxMinutes, null, 'Saturday afternoon')
  assert.deepEqual(defaultTonightOptions(new Date(2026, 10, 28, 16, 0), { mood: 'laugh', company: 'family' }), { mood: 'laugh', company: 'family', maxMinutes: null })
})

test('a mood never suggests something that clashes with it', () => {
  const state = defaultState()
  const details = { runtime: 90, certification: 'PG-13', providers: { stream: [], rent: [], buy: [] } }
  const warAnimation = film(1, { genres: ['Animation', 'Drama', 'War'], voteAverage: 9, details })
  const romcom = film(2, { genres: ['Comedy', 'Romance'], details })
  const family = film(3, { genres: ['Family', 'Animation'], details })
  const music = film(4, { genres: ['Music'], details })
  const ids = tonightPicks([warAnimation, romcom, family, music], state, { mood: 'easy' }).map(pick => pick.movie.id)
  assert.equal(ids.includes(1), false, 'Grave of the Fireflies is not an easy watch')
  assert.equal(ids.length, 3)
})

test('asks how a movie was a couple of hours after leaving to watch it', () => {
  const state = defaultState(); state.onboarded = true
  const hour = 60 * 60 * 1000
  const arrival = film(11, { title: 'Arrival' })
  setWatchlist(state, arrival, true)
  startWatching(state, arrival, 0)
  assert.equal(dueWatchCheck(state, hour), null, 'too early')
  assert.equal(dueWatchCheck(state, 3 * hour)?.movie.title, 'Arrival')
  answerWatchCheck(state, arrival, 'later', 3 * hour)
  assert.equal(dueWatchCheck(state, 4 * hour), null, 'snoozed until tomorrow')
  assert.equal(dueWatchCheck(state, 24 * hour)?.movie.title, 'Arrival')
  answerWatchCheck(state, arrival, 5, 24 * hour)
  assert.equal(state.library['tmdb:11'].rating, 5)
  assert.equal(state.library['tmdb:11'].status, 'seen', 'leaves the watchlist')
  assert.equal(dueWatchCheck(state, 30 * hour), null)
})

test('watch checks stop after two asks or a "not yet"', () => {
  const state = defaultState(); state.onboarded = true
  const day = 24 * 60 * 60 * 1000
  startWatching(state, film(12), 0)
  answerWatchCheck(state, film(12), 'later', day)
  answerWatchCheck(state, film(12), 'later', 2 * day)
  assert.equal(dueWatchCheck(state, 3 * day), null)
  startWatching(state, film(13), 0)
  answerWatchCheck(state, film(13), 'not-yet', day)
  assert.equal(dueWatchCheck(state, 2 * day), null)
  assert.equal(state.library['tmdb:13'], undefined, 'nothing recorded')
})

test('watchlist sorts what you can stream now first and picks from it', () => {
  const state = defaultState()
  state.prefs.services = [{ id: 8, name: 'Netflix' }]
  const providers = stream => ({ region: 'US', providers: { stream, rent: [], buy: [] } })
  const rentOnly = film(21, { voteAverage: 9, details: providers([]) })
  const onNetflix = film(22, { voteAverage: 6, details: providers([{ id: 8, name: 'Netflix', kind: 'subscription' }]) })
  const elsewhere = film(23, { details: providers([{ id: 337, name: 'Disney Plus', kind: 'subscription' }]) })
  const unknown = film(24)
  const ranked = rankWatchlist([rentOnly, unknown, elsewhere, onNetflix], state)
  assert.deepEqual(ranked.map(item => item.movie.id), [22, 23, 21, 24])
  assert.equal(ranked[1].elsewhere.name, 'Disney Plus')
  assert.equal(pickFromWatchlist([rentOnly, onNetflix, elsewhere], state).movie.id, 22)
  assert.equal(pickFromWatchlist([rentOnly, onNetflix, elsewhere], state, [22]).movie.id, 23)
})

test('availability cache feeds the watchlist for a day', () => {
  const state = defaultState()
  const movie = film(25, { details: { region: 'US', providers: { stream: [{ id: 8, name: 'Netflix', kind: 'subscription', url: 'u' }], rent: [], buy: [] } } })
  setWatchlist(state, movie, true)
  cacheAvailability(state, movie, 0)
  const bare = film(25)
  assert.equal(withAvailability(state, bare, 1000).details.providers.stream[0].name, 'Netflix')
  assert.equal(needsAvailability(state, bare, 2 * 24 * 60 * 60 * 1000), true, 'expires')
  state.prefs.region = 'MX'
  assert.equal(needsAvailability(state, bare, 1000), true, 'other region')
})

test('language detection and translation fallback', async () => {
  const { detectLanguage, setLanguage, t, tmdbLocale } = await import('./i18n.js')
  assert.equal(detectLanguage(['es-MX', 'en-US']), 'es')
  assert.equal(detectLanguage(['ru-RU', 'pt-BR']), 'pt')
  assert.equal(detectLanguage(['ru-RU']), 'en')
  setLanguage('es', 'MX')
  assert.equal(t('How was {title}?', { title: 'Dune' }), '¿Qué tal estuvo Dune?')
  assert.equal(t('Some new string'), 'Some new string', 'falls back to English')
  assert.equal(tmdbLocale(), 'es-MX')
  setLanguage('es', 'ES')
  assert.equal(tmdbLocale(), 'es-ES')
  setLanguage('en', 'US')
})

test('group matches need you plus at least one friend', async () => {
  const { groupMatches, friendsWhoWant } = await import('./recommendations.js')
  const state = defaultState()
  setWatchlist(state, film(31, { title: 'Dune' }), true)
  setWatchlist(state, film(32, { title: 'Up' }), true)
  const group = {
    id: 'g1',
    members: [{ id: 'me', name: 'Me', me: true }, { id: 'ana', name: 'Ana' }, { id: 'leo', name: 'Leo' }],
    watchlists: [
      { userId: 'ana', movie: film(31, { title: 'Dune' }) }, { userId: 'leo', movie: film(31, { title: 'Dune' }) },
      { userId: 'ana', movie: film(32, { title: 'Up' }) },
      { userId: 'leo', movie: film(33, { title: 'Heat' }) },
    ],
  }
  const matches = groupMatches(group, state)
  assert.deepEqual(matches.map(m => [m.movie.title, m.count, m.everyone]), [['Dune', 3, true], ['Up', 2, false]])
  assert.deepEqual(friendsWhoWant(film(33), [group]), ['Leo'])
  assert.deepEqual(friendsWhoWant(film(99), [group]), [])
})
