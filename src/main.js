import './style.css'
import { CALIBRATION_TARGET, formatLength, LENGTH_ANY, MAX_RATINGS, MOODS } from './constants.js'
import { html } from './lib/html.js'
import { getLanguage, resolveLanguage, setLanguage, t } from './i18n.js'
import { icon } from './lib/icons.js'
import { emptyModel } from './model.js'
import { catalogMovie, catalogReady, ensureTaste, loadCatalog, rankCatalog, refreshReleases, restoreReleases, tonightCandidates } from './catalog.js'
import { availability, pickFromWatchlist, defaultTonightOptions, diverseRank, isExcluded, learnedFocus, moodFit, movieKey, needsRatingCheck, tasteScore, tonightPicks } from './recommendations.js'
import {
  applySwipe, clearSeen, clearStorage, defaultState, dismissTip, genreState, libraryEntry, setGenreState, loadState, persist,
  resetTips, setRating, setSeen, setWatchlist, togglePref, toggleService, answerWatchCheck, startWatching, cacheAvailability, needsAvailability, watchlistEntries, withAvailability, storage,
} from './store.js'
import {
  currentUser, fullSync, isSupabaseConfigured, pushChange, pushProfile, signInWithEmail,
  signInWithGoogle, signOut, watchAuth,
} from './supabase.js'
import { discoverPage, discoveryLanes, moodCandidates, movieById, movieDetails, recentReleases, releaseSignals, searchMovies, searchPeople, snapshot, trending, verifyRatings, watchProviders } from './tmdb.js'
import { discoverScreen, ghostContent } from './views/discover.js'
import { libraryScreen, searchResults, searchScreen } from './views/lists.js'
import { onboardingScreen } from './views/onboarding.js'
import { peopleResults, profileScreen, signInSheet } from './views/profile.js'
import { movieSheet, sheetFrame } from './views/sheet.js'
import { lengthPercent, tonightSheet } from './views/tonight.js'

// ---------------------------------------------------------------- state

let state = loadState()
// Interface + movie-data language: the one picked in Profile, else the browser's.
setLanguage(resolveLanguage(state.prefs.language, navigator.languages || [navigator.language]), state.prefs.region)
document.documentElement.lang = getLanguage()
const appRoot = document.querySelector('#app')
const sheetRoot = document.querySelector('#sheet')
const toastRoot = document.querySelector('#toast')

const ui = {
  tab: 'discover',
  profilePage: null,
  librarySegment: 'watchlist',
  sheet: null,
  undo: [],
  tonightLoading: false,
  search: { query: '', results: null, loading: false, error: '', token: 0 },
  trending: { items: null, error: '' },
  people: { query: '', results: null, loading: false, error: '', token: 0 },
  signin: { busy: false, sent: false, error: '' },
  syncing: false,
  lastTopKey: null,
}

const known = new Map() // every movie we've seen this session, best (most detailed) version
const catalogKeys = new Set() // movies eligible for the Discover deck
const feed = { lanes: discoveryLanes(state.prefs, learnedFocus(state)), pages: {}, done: new Set(), loading: false, error: '', queue: [], idleSince: 0 }
const detailRequests = new Map()
let drag = null
let mode = null

const save = () => persist(state)
const ctx = () => ({ state, ui, deck: deckState(), user: currentUser(), supabaseEnabled: isSupabaseConfigured, withAvailability: movie => withAvailability(state, findMovie(movie.id) || movie) })

function remember(movie) {
  const key = movieKey(movie)
  const existing = known.get(key)
  if (!existing || (!existing.details && movie.details) || (movie.details && existing.details?.region !== movie.details.region)) known.set(key, existing ? { ...existing, ...movie } : movie)
  else if (!existing.poster && movie.poster) known.set(key, { ...movie, details: existing.details })
  return known.get(key)
}

const findMovie = id => known.get(`tmdb:${id}`) || state.library[`tmdb:${id}`]?.movie || null

// ---------------------------------------------------------------- catalog & deck

// Same random draw until the next swipe, so re-ranking (e.g. after details load) doesn't reshuffle the deck.
const swipeRandom = () => { let s = (state.decided.length + 1) * 2654435761 % 4294967296; return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296) }

function rankQueue() {
  if (catalogReady()) {
    // Main path: the whole catalog ranked by this person's taste model (with smart exploration and variety).
    const bonus = movie => { const full = known.get(movieKey(movie)); if (!full?.details) return 0; const where = availability(full, state.prefs); return where.mine ? 0.15 : where.free ? 0.08 : 0 }
    feed.queue = rankCatalog(state, { count: 12, excludeIds: [state.current?.id].filter(Boolean), recentIds: state.decided.slice(-20).map(key => Number(key.split(':')[1])), bonus, random: swipeRandom() })
      .map(movie => remember(movie))
    return
  }
  const currentId = state.current?.id
  const candidates = []
  for (const key of catalogKeys) {
    const movie = known.get(key)
    if (movie && movie.id !== currentId && !isExcluded(movie, state)) candidates.push(movie)
  }
  feed.queue = diverseRank(candidates, movie => tasteScore(movie, state), state.recentGenres, 12)
}

function deckState() {
  const prefs = state.prefs
  const fresh = movie => known.get(movieKey(movie)) || movie
  let current = state.current && !isExcluded(fresh(state.current), state) ? fresh(state.current) : null
  let waiting = false
  if (current && needsRatingCheck(current, prefs)) {
    // Don't show a card until its real US rating has been checked against the filter.
    ensureDetails(current).then(renderDeckViews).catch(() => { state.current = null; renderDeckViews() })
    current = null
    waiting = true
  } else if (!current) {
    feed.queue = feed.queue.filter(movie => !isExcluded(fresh(movie), state))
    if (!feed.queue.length) rankQueue()
    const index = feed.queue.findIndex(movie => !needsRatingCheck(fresh(movie), prefs))
    if (index >= 0) {
      current = fresh(feed.queue.splice(index, 1)[0])
      state.current = snapshot(current)
      save()
    } else if (feed.queue.length) {
      waiting = true
      queueMicrotask(hydrateQueue)
    }
  }
  feed.queue = feed.queue.filter(movie => !isExcluded(fresh(movie), state) && movie.id !== current?.id)
  const canFetch = !feed.loading && !feed.error && Date.now() - feed.idleSince > 5000 && feed.lanes.some(lane => !feed.done.has(lane.id))
  if (feed.queue.length < 6 && canFetch && !catalogReady()) queueMicrotask(fetchMore)
  const next = waiting ? null : feed.queue.map(fresh).find(movie => !needsRatingCheck(movie, prefs)) || null
  return {
    current,
    next,
    status: catalogReady() ? (waiting ? 'loading' : 'idle') : feed.error ? 'error' : waiting || feed.loading || (!current && !feed.lanes.every(lane => feed.done.has(lane.id))) ? 'loading' : 'idle',
    error: feed.error,
  }
}

// Re-derive lanes from what the model has learned since; existing lanes keep their paging.
function refreshLanes() {
  const next = discoveryLanes(state.prefs, learnedFocus(state))
  const added = next.some(lane => !feed.lanes.some(old => old.id === lane.id))
  feed.lanes = next
  if (added) { feed.idleSince = 0; feed.error = '' }
  return added
}

// Load cast/crew for the next few cards so ranking can use learned actors and directors.
let hydratingQueue = false
async function hydrateQueue() {
  if (hydratingQueue) return
  // With a rating filter on, check more cards at once: some will turn out to be rated too high.
  const pending = feed.queue.slice(0, state.prefs.maxRating ? 10 : 6).filter(movie => known.get(movieKey(movie))?.details?.region !== state.prefs.region)
  if (!pending.length) return
  hydratingQueue = true
  await Promise.all(pending.map(movie => ensureDetails(movie).catch(() => null)))
  hydratingQueue = false
  rankQueue()
  renderDeckViews()
}

function resetFeed({ clearCatalog = false } = {}) {
  feed.lanes = discoveryLanes(state.prefs, learnedFocus(state))
  feed.pages = {}
  feed.done = new Set()
  feed.error = ''
  feed.idleSince = 0
  if (clearCatalog) {
    catalogKeys.clear()
    feed.queue = []
    state.current = null
  }
  rankQueue()
}

async function fetchMore(attempt = 0) {
  if (feed.loading) return
  const lanes = feed.lanes.filter(lane => !feed.done.has(lane.id))
  if (!lanes.length) { renderDeckViews(); return }
  feed.loading = true
  feed.error = ''
  let added = 0
  let failures = 0
  let lastError = ''
  await Promise.all(lanes.map(async lane => {
    const page = feed.pages[lane.id] || 1
    feed.pages[lane.id] = page + 1
    try {
      const { movies, totalPages } = await discoverPage(lane, page)
      if (page >= Math.min(totalPages, 40)) feed.done.add(lane.id)
      for (const movie of movies) {
        const stored = remember(movie)
        const key = movieKey(stored)
        if (!catalogKeys.has(key)) {
          catalogKeys.add(key)
          if (!isExcluded(stored, state)) added++
        }
      }
    } catch (error) {
      failures++
      lastError = error.status === 503 ? 'The movie catalog isn’t configured yet. Add a TMDB token to the server.' : error.message
      feed.pages[lane.id] = page
    }
  }))
  feed.loading = false
  if (failures === lanes.length) feed.error = lastError || 'Couldn’t load movies.'
  rankQueue()
  // Heavy users may have decided everything on the first pages — keep paging until there's a queue.
  if (!feed.error && feed.queue.length < 6 && attempt < 4 && feed.lanes.some(lane => !feed.done.has(lane.id))) return fetchMore(attempt + 1)
  feed.idleSince = added ? 0 : Date.now()
  if (added || feed.error || !state.current) renderDeckViews()
  hydrateQueue()
}

function ensureDetails(movie) {
  const region = state.prefs.region
  const key = movieKey(movie)
  const cached = known.get(key)
  if (cached?.details?.region === region) return Promise.resolve(cached)
  const requestKey = `${key}:${region}`
  if (!detailRequests.has(requestKey)) {
    detailRequests.set(requestKey, movieDetails(movie, region).then(full => {
      const stored = remember({ ...(cached || movie), ...full })
      const entry = state.library[key]
      if (entry) { entry.movie = { ...entry.movie, ...snapshot(stored) }; save() }
      return stored
    }).finally(() => detailRequests.delete(requestKey)))
  }
  return detailRequests.get(requestKey)
}

function hydrateDeck(deck) {
  for (const movie of [deck.current, deck.next]) {
    if (!movie || known.get(movieKey(movie))?.details?.region === state.prefs.region) continue
    ensureDetails(movie).then(() => {
      if ([state.current?.id, feed.queue[0]?.id].includes(movie.id)) renderDeckViews()
    }).catch(() => {})
  }
}

// ---------------------------------------------------------------- rendering

function mountShell() {
  appRoot.className = 'app-shell'
  appRoot.innerHTML = String(html`
    <nav class="tabbar" aria-label="Main">
      <div class="sidebar-brand"><img src="/assets/wannawatch-mark.png" alt=""><span>WannaWatch</span></div>
      ${[['discover', 'sparkles', 'Discover'], ['search', 'search', 'Search'], ['library', 'bookmark', 'Watchlist'], ['profile', 'person', 'Profile']].map(([tab, glyph, label]) => html`
        <button class="tab" data-action="tab" data-tab="${tab}" aria-label="${t(label)}">${icon(glyph)}<span>${t(label)}</span></button>`)}
    </nav>
    <main class="screens">
      ${['discover', 'search', 'library', 'profile'].map(tab => html`<section class="screen screen-${tab}" data-screen="${tab}" hidden></section>`)}
    </main>`)
  for (const screen of appRoot.querySelectorAll('.screen')) {
    screen.addEventListener('scroll', () => {
      const navbar = screen.querySelector('[data-navbar]:not(.pushed)')
      navbar?.classList.toggle('is-collapsed', screen.scrollTop > 38)
    }, { passive: true })
  }
}

function renderTab(tab) {
  const screen = appRoot.querySelector(`[data-screen="${tab}"]`)
  if (!screen) return
  const scrollTop = screen.scrollTop
  const context = ctx()
  if (tab === 'discover') {
    screen.innerHTML = String(discoverScreen(context))
    afterDeckRender(context.deck)
    return
  }
  if (tab === 'search') {
    if (!screen.dataset.mounted) {
      screen.innerHTML = String(searchScreen())
      screen.dataset.mounted = 'true'
    }
    screen.querySelector('[data-search-results]').innerHTML = String(searchResults(context))
    if (!ui.trending.items && !ui.trending.error) loadTrending()
    return
  }
  screen.innerHTML = String(tab === 'library' ? libraryScreen(context) : profileScreen(context))
  screen.scrollTop = scrollTop
  if (tab === 'library' && ui.librarySegment === 'watchlist') loadWatchlistAvailability()
}

// Fetches where each watchlist movie streams (cached a day), then re-sorts the list once.
let availabilityLoading = false
async function loadWatchlistAvailability() {
  if (availabilityLoading) return
  const missing = watchlistEntries(state).map(entry => entry.movie).filter(movie => needsAvailability(state, findMovie(movie.id) || movie))
  if (!missing.length) return
  availabilityLoading = true
  try {
    for (let i = 0; i < missing.length; i += 6) {
      const batch = await Promise.all(missing.slice(i, i + 6).map(movie => ensureDetails(movie).catch(() => null)))
      for (const full of batch) if (full) cacheAvailability(state, full)
    }
    save()
  } finally { availabilityLoading = false }
  if (ui.tab === 'library') renderTab('library')
}

function pickFromMyWatchlist() {
  const skip = ui.sheet?.watchlistPick ? [...(ui.sheet.skipped || []), ui.sheet.movie.id] : []
  const movies = watchlistEntries(state).map(entry => withAvailability(state, findMovie(entry.movie.id) || entry.movie))
  const pick = pickFromWatchlist(movies, state, skip) || (skip.length ? pickFromWatchlist(movies, state) : null)
  if (!pick) return
  openMovie(pick.movie, { watchlistPick: true, skipped: skip.length >= movies.length - 1 ? [] : skip })
}

function renderTabs() {
  for (const button of appRoot.querySelectorAll('.tab')) {
    const active = button.dataset.tab === ui.tab
    button.classList.toggle('active', active)
    if (active) button.setAttribute('aria-current', 'page')
    else button.removeAttribute('aria-current')
  }
  for (const screen of appRoot.querySelectorAll('.screen')) screen.hidden = screen.dataset.screen !== ui.tab
}

function render() {
  if (!state.onboarded) {
    mode = 'onboarding'
    appRoot.className = 'onboarding-root'
    const context = ctx()
    appRoot.innerHTML = String(onboardingScreen(context))
    if (state.onboardingStep === 'calibrate') afterDeckRender(context.deck)
    return
  }
  if (mode !== 'tabs') { mountShell(); mode = 'tabs' }
  renderTabs()
  renderTab(ui.tab)
}

function renderDeckViews() {
  if (drag) { drag.pendingRender = true; return }
  if (!state.onboarded) { if (state.onboardingStep === 'calibrate') render(); return }
  if (mode !== 'tabs') render()
  else if (ui.tab === 'discover') renderTab('discover')
}

function afterDeckRender(deck) {
  const key = deck.current ? movieKey(deck.current) : null
  if (key && key !== ui.lastTopKey) appRoot.querySelector('.card.top')?.classList.add('enter')
  ui.lastTopKey = key
  positionTipArrow()
  hydrateDeck(deck)
}

// Point the Discover popover's arrow at its header button.
function positionTipArrow() {
  const tip = appRoot.querySelector('.tip-popover[data-anchor]')
  if (!tip) return
  const anchor = appRoot.querySelector(`.discover-header [data-action="${tip.dataset.anchor}"]`)
  if (!anchor) return
  const a = anchor.getBoundingClientRect()
  const t = tip.getBoundingClientRect()
  const x = Math.max(22, Math.min(t.width - 22, a.left + a.width / 2 - t.left))
  tip.style.setProperty('--arrow-x', `${x}px`)
}
window.addEventListener('resize', positionTipArrow)

function rerenderAll() {
  render()
  if (ui.sheet) renderSheet()
}

// ---------------------------------------------------------------- sheet

function renderSheet() {
  if (!ui.sheet) return
  const scroller = sheetRoot.querySelector('[data-sheet-scroll]')
  const scrollTop = scroller?.scrollTop || 0
  const content = ui.sheet.kind === 'signin' ? signInSheet(ctx()) : ui.sheet.kind === 'tonight' ? tonightSheet(ctx()) : movieSheet(ctx())
  const wasOpen = sheetRoot.classList.contains('open')
  sheetRoot.innerHTML = String(sheetFrame(content, { label: ui.sheet.kind === 'signin' ? 'Sign in' : ui.sheet.kind === 'tonight' ? 'Tonight' : ui.sheet.movie.title, closeLabel: ui.sheet.kind === 'signin' ? 'Cancel' : ui.sheet.backTo ? 'Back' : 'Done' }))
  const nextScroller = sheetRoot.querySelector('[data-sheet-scroll]')
  if (nextScroller) nextScroller.scrollTop = scrollTop
  if (!wasOpen) {
    sheetRoot.hidden = false
    document.body.classList.add('has-sheet')
    requestAnimationFrame(() => requestAnimationFrame(() => sheetRoot.classList.add('open')))
  }
}

function openMovie(movie, extra = {}) {
  const best = known.get(movieKey(movie)) || movie
  ui.sheet = { kind: 'movie', movie: best, trailer: false, error: '', ...extra }
  renderSheet()
  sheetRoot.querySelector('.sheet-done')?.focus({ preventScroll: true })
  ensureDetails(best).then(full => {
    if (ui.sheet?.kind === 'movie' && ui.sheet.movie.id === full.id) { ui.sheet.movie = full; renderSheet() }
  }).catch(error => {
    if (ui.sheet?.kind === 'movie' && ui.sheet.movie.id === best.id) { ui.sheet.error = error.message || 'Couldn’t load details.'; renderSheet() }
  })
}

function closeSheet() {
  if (!ui.sheet) return
  ui.sheet = null
  sheetRoot.classList.remove('open')
  document.body.classList.remove('has-sheet')
  setTimeout(() => { if (!ui.sheet) { sheetRoot.innerHTML = ''; sheetRoot.hidden = true } }, 360)
}

// ---------------------------------------------------------------- toast

let toastTimer = null
function toast(message, { undo = false, glyph = 'check' } = {}) {
  clearTimeout(toastTimer)
  toastRoot.innerHTML = String(html`<div class="toast" role="status">${icon(glyph)}<span>${t(message)}</span>${undo ? html`<button data-action="undo">${t('Undo')}</button>` : ''}</div>`)
  toastRoot.classList.add('show')
  toastTimer = setTimeout(() => toastRoot.classList.remove('show'), undo ? 4000 : 2400)
}

// ---------------------------------------------------------------- mutations

function remember_undo(label, movie) {
  ui.undo.push({ state: structuredClone(state), label, movie })
  if (ui.undo.length > 10) ui.undo.shift()
}

function commit(change) {
  save()
  if (change) pushChange(change, state)
}

function undo() {
  const last = ui.undo.pop()
  if (!last) return
  state = last.state
  save()
  if (last.movie) pushChange({ type: 'undo', movie: last.movie }, state)
  feed.queue = []
  rankQueue()
  toastRoot.classList.remove('show')
  rerenderAll()
  toast('Undone', { glyph: 'undo' })
}

const swipeToast = { want: 'Added to Watchlist', 'seen-like': 'Marked as loved', 'seen-dislike': 'Marked as not for you', pass: '' }

function performSwipe(action) {
  const movie = known.get(movieKey(state.current)) || state.current
  if (!movie) return
  remember_undo(action === 'pass' ? 'pass' : swipeToast[action].toLowerCase(), movie)
  const change = applySwipe(state, movie, action)
  if (state.onboarded) state.tips.swipes++
  state.current = null
  if (!state.onboarded) {
    state.calibrated++
    if (state.calibrated >= CALIBRATION_TARGET) finishOnboarding()
  }
  commit(change)
  // Every few swipes, let what the model learned open new discovery lanes.
  if (state.decided.length % 8 === 0 && refreshLanes()) fetchMore()
  hydrateQueue()
  if (state.onboarded && swipeToast[action]) toast(swipeToast[action], { undo: true, glyph: action === 'want' ? 'bookmarkFill' : action === 'seen-like' ? 'heartFill' : 'check' })
  renderDeckViews()
}

function showGhost(deck, action, strength) {
  const ghost = deck?.querySelector('[data-ghost]')
  if (!ghost) return
  if (!action) { ghost.classList.remove('visible'); ghost.dataset.gesture = ''; return }
  if (ghost.dataset.gesture !== action) { ghost.innerHTML = String(ghostContent(action)); ghost.dataset.gesture = action }
  ghost.style.setProperty('--strength', String(strength))
  ghost.classList.add('visible')
}

// Big stamp that lands in the middle of the deck when a swipe is committed.
function stampFeedback(deck, action) {
  if (!deck) return
  const rect = deck.getBoundingClientRect()
  const stamp = document.createElement('div')
  stamp.className = `swipe-feedback ${action}`
  stamp.setAttribute('aria-hidden', 'true')
  stamp.style.left = `${rect.left + rect.width / 2}px`
  stamp.style.top = `${rect.top + rect.height * 0.42}px`
  stamp.innerHTML = String(ghostContent(action))
  document.body.appendChild(stamp)
  setTimeout(() => stamp.remove(), 700)
}

function flyOut(action, card = appRoot.querySelector('.card.top')) {
  if (!card || card.dataset.leaving) return
  card.dataset.leaving = 'true'
  const deck = card.parentElement
  showGhost(deck, null)
  stampFeedback(deck, action)
  const exits = { want: [1, 0], pass: [-1, 0], 'seen-like': [0, -1], 'seen-dislike': [0, 1] }
  const [dx, dy] = exits[action]
  const current = new DOMMatrix(getComputedStyle(card).transform)
  card.dataset.gesture = action
  card.style.setProperty('--strength', '1')
  card.style.transition = 'transform .32s cubic-bezier(.3,.1,.6,1), opacity .32s ease'
  card.style.transform = `translate(${current.m41 + dx * window.innerWidth * 1.1}px, ${current.m42 + dy * window.innerHeight}px) rotate(${dx * 18}deg)`
  card.style.opacity = '0'
  navigator.vibrate?.(8)
  setTimeout(() => performSwipe(action), 260)
}

function finishOnboarding() {
  state.onboarded = true
  state.onboardingStep = 'done'
  state.tutorialSeen = state.tutorialSeen || state.calibrated > 0
  ui.tab = 'discover'
  pushProfile(state)
  setTimeout(() => toast('Your feed is ready'), 300)
}

function changeLibrary(label, mutate) {
  const movie = ui.sheet?.movie
  if (!movie) return
  remember_undo(label, movie)
  const change = mutate(movie)
  if (!change) { ui.undo.pop(); return }
  commit(change)
  rankQueue()
  rerenderAll()
  return change
}

function setMaxRating(value, force = false) {
  if (!force && value === state.prefs.maxRating) return
  state.prefs.maxRating = value
  prefsChanged({ clearCatalog: true })
  // Trending and search were fetched under the old limit.
  ui.trending = { items: null, error: '' }
  if (ui.search.query.trim()) scheduleSearch(ui.search.query)
  fetchMore()
  render()
}

function prefsChanged({ clearCatalog = false } = {}) {
  save()
  resetFeed({ clearCatalog })
  clearTimeout(prefsChanged.timer)
  prefsChanged.timer = setTimeout(() => pushProfile(state), 800)
}

// ---------------------------------------------------------------- data loaders

async function loadTrending() {
  try {
    ui.trending.items = await filterByRating((await trending(state.prefs)).map(remember))
  } catch (error) {
    ui.trending.error = error.status === 503 ? 'The movie catalog isn’t configured yet.' : error.message
  }
  if (ui.tab === 'search') renderTab('search')
}

// Search results carry no rating, so look each one up when a rating limit is on.
function filterByRating(movies) {
  return verifyRatings(movies, state.prefs, movie => known.get(movieKey(movie))?.details?.certification)
}

let searchTimer = null
// Onboarding "pick movies you love" search: re-renders only the grid so the input keeps focus.
let favoriteTimer = null
function scheduleFavoriteSearch(query) {
  ui.favorites = { query, results: null }
  clearTimeout(favoriteTimer)
  const rerender = () => {
    const grid = appRoot.querySelector('[data-love-grid]')
    if (!grid) return
    const fresh = document.createElement('div')
    fresh.innerHTML = String(onboardingScreen(ctx()))
    grid.replaceWith(fresh.querySelector('[data-love-grid]'))
  }
  if (query.trim().length < 2) { rerender(); return }
  favoriteTimer = setTimeout(async () => {
    try { ui.favorites.results = (await searchMovies(query)).slice(0, 18).map(remember) } catch { ui.favorites.results = [] }
    if (ui.favorites.query === query) rerender()
  }, 300)
}

function scheduleSearch(query) {
  ui.search.query = query
  clearTimeout(searchTimer)
  const token = ++ui.search.token
  if (!query.trim()) {
    Object.assign(ui.search, { results: null, loading: false, error: '' })
    renderTab('search')
    return
  }
  ui.search.loading = true
  searchTimer = setTimeout(async () => {
    try {
      let results = (await searchMovies(query.trim())).slice(0, 25).map(remember)
      if (token !== ui.search.token) return
      results = await filterByRating(results)
      if (token !== ui.search.token) return
      Object.assign(ui.search, { results, loading: false, error: '' })
    } catch (error) {
      if (token !== ui.search.token) return
      Object.assign(ui.search, { results: null, loading: false, error: error.message })
    }
    renderTab('search')
  }, 280)
  if (!ui.search.results) renderTab('search')
}

let peopleTimer = null
function schedulePeopleSearch(query) {
  ui.people.query = query
  clearTimeout(peopleTimer)
  const token = ++ui.people.token
  const target = () => appRoot.querySelector('[data-people-results]')
  const paint = () => { const el = target(); if (el) el.innerHTML = String(peopleResults(ui, new Set(state.prefs.people.map(person => person.id)))) }
  if (query.trim().length < 2) { Object.assign(ui.people, { results: null, loading: false, error: '' }); paint(); return }
  ui.people.loading = true
  paint()
  peopleTimer = setTimeout(async () => {
    try {
      const results = await searchPeople(query.trim())
      if (token !== ui.people.token) return
      Object.assign(ui.people, { results, loading: false, error: '' })
    } catch (error) {
      if (token !== ui.people.token) return
      Object.assign(ui.people, { results: null, loading: false, error: error.message })
    }
    paint()
  }, 300)
}

// ---- Tonight: three picks with optional mood / time / company chips.
function openTonight() {
  ui.sheet = { kind: 'tonight', options: defaultTonightOptions(new Date(), state.tonightOptions), picks: [], loading: true, error: '' }
  renderSheet()
  computeTonight()
}

let tonightToken = 0
async function computeTonight() {
  const sheet = ui.sheet
  if (sheet?.kind !== 'tonight') return
  const token = ++tonightToken
  const stale = () => token !== tonightToken
  sheet.loading = true
  sheet.error = ''
  renderSheet()
  try {
    const options = sheet.options
    if (catalogReady()) {
      // Main path: the taste model over the whole catalog (and your watchlist), already filtered by length/mood/company.
      const { movies, scores, watchlist } = tonightCandidates(state, options)
      const detailed = await Promise.all(movies.map(movie => ensureDetails(remember(movie)).catch(() => null)))
      if (stale()) return
      sheet.picks = tonightPicks(detailed.filter(Boolean), state, { ...options, scores, watchlist })
      sheet.loading = false
      if (ui.sheet === sheet) renderSheet()
      return
    }
    if (catalogKeys.size < 30) await fetchMore()
    let pool = [...catalogKeys].map(key => known.get(key)).filter(Boolean)
    if (options.mood) pool = pool.concat((await moodCandidates(state.prefs, MOODS[options.mood].genres)).map(remember))
    const unique = [...new Map(pool.map(movie => [movie.id, known.get(movieKey(movie)) || movie])).values()]
      .filter(movie => movie.id !== state.current?.id && !isExcluded(movie, state) && !state.tonightHistory.includes(movieKey(movie)))
    // Load details (runtime, rating, where to stream) for the most promising ones, then pick.
    const shortlist = unique.map(movie => ({ movie, score: tasteScore(movie, state) + moodFit(movie, options.mood) * 12 }))
      .sort((a, b) => b.score - a.score).slice(0, 14).map(item => item.movie)
    const detailed = await Promise.all(shortlist.map(movie => ensureDetails(movie).catch(() => null)))
    if (stale()) return
    sheet.picks = tonightPicks(detailed.filter(Boolean), state, options)
  } catch (error) {
    if (stale()) return
    sheet.error = error.message || 'Couldn’t pick movies.'
  }
  sheet.loading = false
  if (ui.sheet === sheet) renderSheet()
}

let providersRequest = null
function loadProviders() {
  const region = state.prefs.region
  if (ui.providers?.region === region && !ui.providers.error) return
  if (providersRequest) return
  providersRequest = watchProviders(region)
    .then(items => { ui.providers = { region, items } })
    .catch(error => { ui.providers = { region, items: [], error: error.message } })
    .finally(() => { providersRequest = null; if (ui.tab === 'profile') renderTab('profile') })
}

// Upgrades data migrated from the first prototype (titles only → full TMDB records).
async function hydrateLegacy() {
  let changed = false
  for (const entry of Object.values(state.library).filter(item => !item.movie?.title).slice(0, 40)) {
    try { entry.movie = snapshot(await movieById(entry.movie.id)); changed = true } catch {}
  }
  for (const title of state.legacySavedTitles.splice(0)) {
    try {
      const match = (await searchMovies(title)).find(movie => movie.title.toLowerCase() === title.toLowerCase())
      if (match) { setWatchlist(state, match, true); changed = true }
    } catch {}
  }
  for (const person of state.prefs.people.filter(item => !item.id)) {
    try {
      const match = (await searchPeople(person.name)).find(item => item.name.toLowerCase() === person.name.toLowerCase())
      if (match) { person.id = match.id; changed = true }
    } catch {}
  }
  state.prefs.people = state.prefs.people.filter(person => person.id)
  save()
  if (changed) { resetFeed(); rerenderAll() }
}

// ---------------------------------------------------------------- actions

const actions = {
  tab(el) {
    const tab = el.dataset.tab
    if (el.dataset.segment) ui.librarySegment = el.dataset.segment
    if (tab === ui.tab) {
      const screen = appRoot.querySelector(`[data-screen="${tab}"]`)
      if (tab === 'profile' && ui.profilePage) { ui.profilePage = null; renderTab(tab) }
      else screen?.scrollTo({ top: 0, behavior: 'smooth' })
      if (tab === 'search') appRoot.querySelector('[data-search]')?.focus()
      return
    }
    ui.tab = tab
    renderTabs()
    renderTab(tab)
  },
  undo() { undo() },
  'open-current'() { if (state.current) openMovie(state.current) },
  'open-movie'(el) {
    const movie = findMovie(Number(el.dataset.id))
    if (!movie) return
    // From Tonight's picks, "Back" returns to the picks instead of closing everything.
    openMovie(movie, ui.sheet?.kind === 'tonight' ? { backTo: ui.sheet } : {})
  },
  'close-sheet'() {
    if (ui.sheet?.backTo) { ui.sheet = ui.sheet.backTo; renderSheet(); return }
    closeSheet()
  },
  trailer() { if (ui.sheet) { ui.sheet.trailer = true; renderSheet() } },
  tonight() { openTonight() },
  'tonight-another'() { openTonight() },
  'tonight-option'(el) {
    const sheet = ui.sheet
    if (sheet?.kind !== 'tonight') return
    const { group, value } = el.dataset
    const current = sheet.options[group]
    sheet.options = { ...sheet.options, [group]: current === value ? (group === 'time' ? 'any' : null) : value }
    state.tonightOptions = { mood: sheet.options.mood, company: sheet.options.company }
    save()
    computeTonight()
  },
  'tonight-more'() {
    const sheet = ui.sheet
    if (sheet?.kind !== 'tonight') return
    for (const pick of sheet.picks) if (!state.tonightHistory.includes(movieKey(pick.movie))) state.tonightHistory.push(movieKey(pick.movie))
    save()
    computeTonight()
  },
  'tonight-services'() {
    closeSheet()
    ui.tab = 'profile'
    ui.profilePage = 'services'
    loadProviders()
    render()
  },
  'pref-service'(el) {
    const provider = ui.providers?.items?.find(item => item.id === Number(el.dataset.id))
    if (!provider) return
    toggleService(state, provider)
    prefsChanged({ clearCatalog: state.prefs.servicesOnly })
    if (state.prefs.servicesOnly) fetchMore()
    render()
  },
  'dismiss-tip'(el) {
    dismissTip(state, el.dataset.tip)
    save()
    const card = el.closest('[data-tip-card]')
    if (!card) return
    card.classList.add('tip-leaving')
    setTimeout(() => card.remove(), 220)
  },
  'reset-tips'() {
    resetTips(state)
    save()
    render()
    toast('Tips will show again', { glyph: 'info' })
  },
  'watchlist-pick'() { pickFromMyWatchlist() },
  'watch-start'(el) {
    const movie = el.dataset.id ? findMovie(Number(el.dataset.id)) : ui.sheet?.movie
    if (!movie) return
    startWatching(state, movie)
    save()
  },
  'watch-check'(el) {
    const id = Number(el.dataset.id)
    const check = state.watchChecks.find(item => item.movie.id === id)
    if (!check) return
    const raw = el.dataset.answer
    const answer = /^[1-5]$/.test(raw) ? Number(raw) : raw
    const change = answerWatchCheck(state, findMovie(id) || check.movie, answer)
    commit(change)
    if (change) { rankQueue(); toast(answer >= 4 ? 'Glad you liked it' : 'Thanks, noted', { glyph: 'starFill' }) }
    const card = appRoot.querySelector('[data-watch-check]')
    card?.classList.add('tip-leaving')
    setTimeout(() => { if (ui.tab === 'discover') renderTab('discover') }, 200)
  },
  'dismiss-tutorial'() { state.tutorialSeen = true; save(); appRoot.querySelector('.tutorial')?.remove() },
  'retry-catalog'() {
    feed.error = ''
    if (feed.lanes.every(lane => feed.done.has(lane.id))) { feed.pages = {}; feed.done = new Set() }
    fetchMore()
    renderDeckViews()
  },
  'toggle-watchlist'() {
    const on = libraryEntry(state, ui.sheet?.movie)?.status !== 'watchlist'
    const change = changeLibrary(on ? 'watchlist add' : 'watchlist removal', movie => setWatchlist(state, movie, on))
    if (change) toast(on ? 'Added to Watchlist' : 'Removed from Watchlist', { undo: true, glyph: on ? 'bookmarkFill' : 'trash' })
  },
  seen(el) {
    const reaction = el.dataset.reaction
    if (libraryEntry(state, ui.sheet?.movie)?.reaction === reaction) return
    changeLibrary('reaction', movie => setSeen(state, movie, reaction))
  },
  rate(el) { changeLibrary('rating', movie => setRating(state, movie, Number(el.dataset.value))) },
  'clear-seen'() { changeLibrary('watched mark', movie => clearSeen(state, movie)) },
  segment(el) { ui.librarySegment = el.dataset.segment; renderTab('library') },
  'clear-search'() {
    const input = appRoot.querySelector('[data-search]')
    if (input) { input.value = ''; input.focus() }
    appRoot.querySelector('.search-clear')?.setAttribute('hidden', '')
    scheduleSearch('')
  },
  'profile-page'(el) { ui.profilePage = el.dataset.page; if (el.dataset.page === 'services') loadProviders(); const screen = appRoot.querySelector('[data-screen="profile"]'); renderTab('profile'); if (screen) screen.scrollTop = 0; screen?.firstElementChild?.nextElementSibling?.classList.add('push-in') },
  'profile-back'() { ui.profilePage = null; Object.assign(ui.people, { query: '', results: null }); renderTab('profile') },
  'pref-genre'(el) {
    const genre = el.dataset.value
    const next = genreState(state, genre) === 'favorite' ? null : 'favorite'
    if (!setGenreState(state, genre, next)) toast('You can pick up to 6 favorite genres', { glyph: 'info' })
    prefsChanged({ clearCatalog: state.prefs.genreMode === 'only' })
    if (state.prefs.genreMode === 'only') fetchMore()
    render()
  },
  'pref-genre-hidden'(el) {
    const genre = el.dataset.value
    const next = genreState(state, genre) === 'hidden' ? null : 'hidden'
    if (!setGenreState(state, genre, next)) toast('You can hide up to 12 genres', { glyph: 'info' })
    prefsChanged({ clearCatalog: true })
    fetchMore()
    render()
  },
  'pref-genre-mode'(el) {
    if (state.prefs.genreMode === el.dataset.value) return
    state.prefs.genreMode = el.dataset.value
    prefsChanged({ clearCatalog: true })
    fetchMore()
    render()
  },
  'pref-rating-mode'(el) {
    if (state.prefs.ratingMode === el.dataset.value) return
    state.prefs.ratingMode = el.dataset.value
    if (state.prefs.maxRating) setMaxRating(state.prefs.maxRating, true)
    else { save(); render() }
  },
  'pref-person'(el) {
    const person = ui.people.results?.find(item => item.id === Number(el.dataset.id))
    if (!person) return
    if (!togglePref(state, 'people', { id: person.id, name: person.name, role: person.role }, (a, b) => a.id === b.id)) toast('You can pick up to 12 people', { glyph: 'info' })
    prefsChanged()
    render()
  },
  'pref-person-remove'(el) { state.prefs.people = state.prefs.people.filter(person => person.name !== el.dataset.name); prefsChanged(); render() },
  'pref-language'(el) {
    const value = el.dataset.value || null
    if (value === state.prefs.language) return
    state.prefs.language = value
    save()
    // Titles, overviews and every label change: a fresh start is simplest.
    location.reload()
  },
  'pref-region'(el) {
    state.prefs.region = el.dataset.value
    setLanguage(getLanguage(), state.prefs.region)
    prefsChanged()
    render()
    hydrateDeck(deckState())
  },
  'pref-rating'(el) {
    const value = el.dataset.value || null
    if (!MAX_RATINGS.some(item => item.value === value) || value === state.prefs.maxRating) return
    setMaxRating(value)
  },
  'onboard-next'(el) {
    state.onboardingStep = el.dataset.step
    if (el.dataset.step === 'calibrate') { resetFeed(); feed.queue = []; state.current = null }
    save()
    render()
    window.scrollTo(0, 0)
  },
  'love-toggle'(el) {
    const id = Number(el.dataset.id)
    const movie = findMovie(id) || catalogMovie(id) || (ui.favorites?.results || []).find(item => item.id === id)
    if (!movie) return
    const loved = libraryEntry(state, movie)?.reaction === 'seen-like'
    commit(loved ? clearSeen(state, movie) : setSeen(state, remember(movie), 'seen-like'))
    render()
  },
  'onboard-back'() { state.onboardingStep = 'people'; save(); render() },
  'finish-onboarding'() { finishOnboarding(); save(); render() },
  retrain() {
    if (!confirm(t('Reset your taste profile? Your watchlist and ratings stay, and movies you passed on can show up again.'))) return
    state.genreWeights = {}
    state.model = emptyModel()
    state.decided = Object.keys(state.library)
    state.recentGenres = []
    state.tonightHistory = []
    state.seed = Math.random()
    state.current = null
    ui.undo = []
    save()
    resetFeed()
    render()
    toast('Taste profile reset')
  },
  erase() {
    if (!confirm(t('Erase all WannaWatch data on this device? This removes your watchlist, ratings and preferences and can’t be undone.'))) return
    clearStorage()
    state = defaultState()
    ui.undo = []
    ui.tab = 'discover'
    ui.profilePage = null
    resetFeed({ clearCatalog: true })
    closeSheet()
    render()
  },
  async signout() {
    await signOut()
    toast('Signed out')
    render()
  },
  'open-signin'() { ui.signin = { busy: false, sent: false, error: '' }; ui.sheet = { kind: 'signin' }; renderSheet() },
  async 'signin-google'() {
    try { await signInWithGoogle() } catch (error) { ui.signin.error = error.message; renderSheet() }
  },
}

document.addEventListener('click', event => {
  const target = event.target.closest('[data-action]')
  if (!target || target.disabled) return
  const handler = actions[target.dataset.action]
  if (!handler) return
  // Links still open normally; their handler only records what happened.
  if (target.tagName !== 'A') event.preventDefault()
  handler(target)
})

document.addEventListener('input', event => {
  if (event.target.matches('[data-search]')) {
    appRoot.querySelector('.search-clear')?.toggleAttribute('hidden', !event.target.value)
    scheduleSearch(event.target.value)
  } else if (event.target.matches('[data-fav-search]')) {
    scheduleFavoriteSearch(event.target.value)
  } else if (event.target.matches('[data-people-search]')) {
    schedulePeopleSearch(event.target.value)
  } else if (event.target.matches('[data-tonight-length]')) {
    // Live label while dragging; picks refresh when the slider is released.
    const label = sheetRoot.querySelector('[data-length-label]')
    if (label) label.textContent = formatLength(Number(event.target.value))
    event.target.style.setProperty('--fill-pct', `${lengthPercent(Number(event.target.value))}%`)
  }
})

document.addEventListener('change', event => {
  if (event.target.matches('[data-tonight-length]') && ui.sheet?.kind === 'tonight') {
    const value = Number(event.target.value)
    ui.sheet.options = { ...ui.sheet.options, maxMinutes: value >= LENGTH_ANY ? null : value }
    computeTonight()
    return
  }
  const toggle = event.target.dataset?.switch
  if (toggle === 'include-free' || toggle === 'services-only') {
    state.prefs[toggle === 'include-free' ? 'includeFree' : 'servicesOnly'] = event.target.checked
    prefsChanged({ clearCatalog: true })
    fetchMore()
    render()
    return
  }
  if (!event.target.matches('[data-hide-r]')) return
  const on = event.target.checked
  if (on) state.prefs.ratingMode = 'max'
  setMaxRating(on ? (['G', 'PG'].includes(state.prefs.maxRating) ? state.prefs.maxRating : 'PG-13') : null)
  toast(on ? 'R-rated movies hidden' : 'R-rated movies shown', { glyph: 'shield' })
})

document.addEventListener('submit', async event => {
  if (!event.target.matches('[data-signin-form]')) return
  event.preventDefault()
  const email = new FormData(event.target).get('email')?.toString().trim()
  if (!email) return
  ui.signin = { busy: true, sent: false, error: '' }
  renderSheet()
  try {
    await signInWithEmail(email)
    ui.signin = { busy: false, sent: true, error: '' }
  } catch (error) {
    ui.signin = { busy: false, sent: false, error: error.message }
  }
  renderSheet()
})

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && ui.sheet) { closeSheet(); return }
  if (event.target.closest('input, textarea, select') || ui.sheet) return
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); undo(); return }
  const deckVisible = (!state.onboarded && state.onboardingStep === 'calibrate') || (state.onboarded && ui.tab === 'discover')
  if (!deckVisible || event.metaKey || event.ctrlKey || event.altKey) return
  const action = { ArrowLeft: 'pass', ArrowRight: 'want', ArrowUp: 'seen-like', ArrowDown: 'seen-dislike' }[event.key]
  if (action && state.current) { event.preventDefault(); flyOut(action) }
  else if ((event.key === 'Enter' || event.key === ' ') && state.current && (event.target === document.body || event.target.closest('.card.top'))) { event.preventDefault(); openMovie(state.current) }
})

// ---------------------------------------------------------------- gestures

function gestureFor(dx, dy) {
  if (Math.hypot(dx, dy) < 24) return null
  if (Math.abs(dx) >= Math.abs(dy) * 0.9) return dx > 0 ? 'want' : 'pass'
  return dy < 0 ? 'seen-like' : 'seen-dislike'
}

document.addEventListener('pointerdown', event => {
  const card = event.target.closest('.card.top')
  if (!card || card.dataset.leaving || event.button > 0 || event.target.closest('button, a')) return
  appRoot.querySelector('.tutorial') && actions['dismiss-tutorial']()
  drag = { card, id: event.pointerId, x: event.clientX, y: event.clientY, t: performance.now(), dx: 0, dy: 0, pendingRender: false }
  card.setPointerCapture(event.pointerId)
  card.classList.add('dragging')
  card.classList.remove('enter')
  card.style.transition = 'none'
})

document.addEventListener('pointermove', event => {
  if (!drag || event.pointerId !== drag.id) return
  drag.dx = event.clientX - drag.x
  drag.dy = event.clientY - drag.y
  const { card, dx, dy } = drag
  const gesture = gestureFor(dx, dy)
  const strength = Math.min(1, Math.hypot(dx, dy) / 110)
  card.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 16}deg)`
  card.dataset.gesture = gesture || ''
  card.style.setProperty('--strength', String(strength))
  card.parentElement?.style.setProperty('--progress', String(strength))
  showGhost(card.parentElement, gesture, strength)
})

function endDrag(event, cancelled = false) {
  if (!drag || event.pointerId !== drag.id) return
  const { card, dx, dy, t } = drag
  const pending = drag.pendingRender
  drag = null
  card.classList.remove('dragging')
  card.parentElement?.style.setProperty('--progress', '0')
  const distance = Math.hypot(dx, dy)
  const velocity = distance / Math.max(1, performance.now() - t)
  const gesture = !cancelled && (distance > 110 || (distance > 45 && velocity > 0.6)) ? gestureFor(dx, dy) : null
  if (gesture) { flyOut(gesture, card); return }
  showGhost(card.parentElement, null)
  card.style.transition = 'transform .35s cubic-bezier(.2,1.3,.4,1)'
  card.style.transform = ''
  card.dataset.gesture = ''
  card.style.setProperty('--strength', '0')
  if (!cancelled && distance < 6 && state.current) openMovie(state.current)
  if (pending) setTimeout(renderDeckViews, 360)
}

document.addEventListener('pointerup', event => endDrag(event))
document.addEventListener('pointercancel', event => endDrag(event, true))

// Sheet: drag the handle down to dismiss.
let sheetDrag = null
sheetRoot.addEventListener('pointerdown', event => {
  if (!event.target.closest('[data-sheet-handle]') || event.target.closest('button')) return
  const sheet = sheetRoot.querySelector('.sheet')
  sheetDrag = { sheet, y: event.clientY, dy: 0, id: event.pointerId }
  sheet.setPointerCapture(event.pointerId)
  sheet.style.transition = 'none'
})
sheetRoot.addEventListener('pointermove', event => {
  if (!sheetDrag || event.pointerId !== sheetDrag.id) return
  sheetDrag.dy = Math.max(0, event.clientY - sheetDrag.y)
  sheetDrag.sheet.style.transform = `translateY(${sheetDrag.dy}px)`
})
const endSheetDrag = event => {
  if (!sheetDrag || event.pointerId !== sheetDrag.id) return
  const { sheet, dy } = sheetDrag
  sheetDrag = null
  sheet.style.transition = ''
  sheet.style.transform = ''
  if (dy > 120) closeSheet()
}
sheetRoot.addEventListener('pointerup', endSheetDrag)
sheetRoot.addEventListener('pointercancel', endSheetDrag)

// ---------------------------------------------------------------- boot

render()

// Taste-vector catalog: once it's here, Discover ranks the whole catalog with the personal taste model.
loadCatalog('').then(() => {
  restoreReleases(storage)
  ensureTaste(state)
  save()
  feed.queue = []
  rankQueue()
  if (!state.onboarded) render()
  else renderDeckViews()
  // New releases since the catalog was built: checked about once a day, then ranked like everything else.
  refreshReleases({ storage, region: state.prefs.region, list: recentReleases, signals: releaseSignals })
    .then(added => { if (added) { feed.queue = []; rankQueue() } })
    .catch(error => console.warn('[releases]', error.message))
}).catch(error => console.warn('[catalog]', error.message))
fetchMore()
if (state.legacySavedTitles.length || state.prefs.people.some(person => !person.id) || Object.values(state.library).some(entry => !entry.movie?.title)) hydrateLegacy()

watchAuth(async (user, event) => {
  if (user && ui.sheet?.kind === 'signin') closeSheet()
  if (user && (event === 'SIGNED_IN' || event === 'INITIAL')) {
    ui.syncing = true
    rerenderAll()
    try {
      await fullSync(state)
      save()
      resetFeed()
      if (event === 'SIGNED_IN') toast('Signed in. Your library is synced.', { glyph: 'cloud' })
    } catch (error) {
      console.warn('[sync] full sync failed', error)
    }
    ui.syncing = false
  }
  rerenderAll()
})
