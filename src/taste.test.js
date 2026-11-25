import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyTaste, features, meanScore, observe, rank, ratingSignal, sampleProfile, SIGNALS } from './taste.js'
import { decodeCatalog, ensureTaste, isNewRelease, learnTaste, rankCatalog, refreshReleases, restoreReleases, useCatalog } from './catalog.js'
import { defaultState, setSeen } from './store.js'

const unit = values => { const n = Math.hypot(...values); return Float32Array.from(values, v => v / n) }
const action = unit([1, 0.2, 0, 0])
const romance = unit([0, 0, 1, 0.1])
const x = v => features(v, { vote: 7, votes: 5000 })

test('liking a kind of movie raises similar ones and lowers the opposite', () => {
  const taste = emptyTaste(4)
  const before = meanScore(taste, x(action)) - meanScore(taste, x(romance))
  observe(taste, x(action), SIGNALS['seen-like'])
  observe(taste, x(romance), SIGNALS['seen-dislike'])
  assert.ok(meanScore(taste, x(action)) - meanScore(taste, x(romance)) > before + 0.1)
})

test('strong signals move the model more than a pass', () => {
  const a = emptyTaste(4), b = emptyTaste(4)
  observe(a, x(action), SIGNALS.pass)
  observe(b, x(action), SIGNALS['seen-dislike'])
  assert.ok(meanScore(b, x(action)) < meanScore(a, x(action)))
  assert.equal(ratingSignal(5).y, 1)
  assert.equal(ratingSignal(1).y, -1)
})

test('exploration fades as the model learns', () => {
  const spread = taste => {
    let s = 7
    const random = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    const base = sampleProfile(taste, () => 0.5)
    let total = 0
    for (let i = 0; i < 50; i++) total += 1 - sampleProfile(taste, random).reduce((sum, v, d) => sum + v * base[d], 0)
    return total
  }
  const early = emptyTaste(4); observe(early, x(action), SIGNALS.want)
  const later = emptyTaste(4); for (let i = 0; i < 30; i++) observe(later, x(action), SIGNALS.want)
  assert.ok(spread(later) < spread(early))
})

test('ranking prefers the learned taste and keeps variety', () => {
  const taste = emptyTaste(4)
  for (let i = 0; i < 5; i++) observe(taste, x(action), SIGNALS['seen-like'])
  const items = [
    { id: 1, vector: action, x: x(action) },
    { id: 2, vector: unit([0.98, 0.25, 0, 0]), x: x(unit([0.98, 0.25, 0, 0])) },
    { id: 3, vector: romance, x: x(romance) },
  ]
  assert.equal(rank(taste, items, { count: 1, explore: false, diversity: 0 })[0].id, 1)
  const varied = rank(taste, items, { count: 2, explore: false, diversity: 5 })
  assert.deepEqual(varied.map(i => i.id), [1, 3], 'strong diversity skips the near-duplicate')
})

test('catalog: swipes teach the taste model and the deck skips decided movies', () => {
  const k = 4
  const vectors = [action, unit([0.9, 0.4, 0, 0]), romance, unit([0.1, 0, 0.95, 0.3])]
  const bytes = new Int8Array(vectors.length * k)
  vectors.forEach((v, i) => v.forEach((value, d) => { bytes[i * k + d] = Math.round(value * 127) }))
  useCatalog(decodeCatalog({
    version: 1, k,
    movies: [[1, 'Heat', 1995, [28], '/a.jpg', 8, 9000, 50, 'en', 'R', 170, ''], [2, 'Ronin', 1998, [28], '/b.jpg', 7, 3000, 20, 'en', 'R', 122, ''], [3, 'Notting Hill', 1999, [10749], '/c.jpg', 7, 5000, 30, 'en', 'PG-13', 124, ''], [4, 'Sabrina', 1995, [10749], '/d.jpg', 6.5, 900, 10, 'en', 'PG', 127, '']],
    vectors: Buffer.from(bytes.buffer).toString('base64'),
  }))
  const state = defaultState()
  ensureTaste(state)
  setSeen(state, { id: 1, title: 'Heat', poster: '/a.jpg', genres: ['Action'] }, 'seen-like')
  learnTaste(state, { id: 3 }, SIGNALS['seen-dislike'])
  const deck = rankCatalog(state, { count: 2, explore: false })
  assert.equal(deck[0].title, 'Ronin', 'closest to what they loved comes first')
  assert.ok(!deck.some(movie => movie.id === 1), 'already decided movies are skipped')
  state.prefs.maxRating = 'PG'
  assert.deepEqual(rankCatalog(state, { count: 3, explore: false }).map(m => m.id), [4], 'rating filter applies to the catalog')
})

test('new releases join the catalog with a vector from the films their fans liked', async () => {
  const k = 4
  const vectors = [action, unit([0.9, 0.4, 0, 0]), romance, unit([0.1, 0, 0.95, 0.3]), unit([0.8, 0.5, 0.1, 0])]
  const bytes = new Int8Array(vectors.length * k)
  vectors.forEach((v, i) => v.forEach((value, d) => { bytes[i * k + d] = Math.round(value * 127) }))
  const file = {
    version: 3, k,
    movies: [[1, 'Heat', 1995, [28], '/a.jpg', 8, 9000, 50, 'en', 'R', 170, ''], [2, 'Ronin', 1998, [28], '/b.jpg', 7, 3000, 20, 'en', 'R', 122, ''], [3, 'Notting Hill', 1999, [10749], '/c.jpg', 7, 5000, 30, 'en', 'PG-13', 124, ''], [4, 'Sabrina', 1995, [10749], '/d.jpg', 6.5, 900, 10, 'en', 'PG', 127, ''], [5, 'Collateral', 2004, [28], '/e.jpg', 7.5, 6000, 30, 'en', 'R', 120, '']],
    vectors: Buffer.from(bytes.buffer).toString('base64'),
  }
  useCatalog(decodeCatalog(file))
  const memory = new Map()
  const storage = { get: key => memory.get(key) ?? null, set: (key, value) => memory.set(key, value) }
  const today = new Date().toISOString().slice(0, 10)
  const release = { id: 99, title: 'New Heist', year: today.slice(0, 4), releaseDate: today, genres: ['Action'], allGenres: ['Action'], poster: '/n.jpg', voteAverage: 7.8, voteCount: 40, runtime: 115 }
  let lists = 0
  const options = {
    storage, region: 'US',
    list: async () => { lists++; return [release, { id: 1 }] },
    signals: async id => ({ movie: release, cert: 'R', tvMovie: false, neighbors: [1, 5, 2] }),
  }
  assert.equal(await refreshReleases(options), 1, 'only the film the catalog lacks is added')
  assert.ok(isNewRelease(99))
  assert.equal(await refreshReleases(options), 0, 'checked at most about once a day')
  assert.equal(lists, 1)

  const state = defaultState()
  ensureTaste(state)
  learnTaste(state, { id: 2 }, SIGNALS['seen-like'])
  const deck = rankCatalog(state, { count: 3, explore: false }).map(movie => movie.id)
  assert.ok(deck.includes(99), 'an action fan sees the new action film')
  assert.ok(!deck.includes(4) || deck.indexOf(99) < deck.indexOf(4), 'ahead of the romance')

  // Next launch: the saved releases come back without asking TMDB again.
  useCatalog(decodeCatalog(file))
  assert.ok(!isNewRelease(99))
  assert.equal(restoreReleases(storage), 1)
  assert.ok(isNewRelease(99))
})

