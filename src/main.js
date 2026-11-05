import './style.css'
import { supabase, isSupabaseConfigured, syncProfile, recordInteraction, addToWatchlist, upsertMovie } from './supabase.js'
import { diverseRank, isExcluded, movieIdentity, movieTitleKey, pickTonight, sameMovie, tonightFitScore } from './recommendations.js'

const demoMovies = [
  { title: 'The Green Knight', year: '2021', runtime: '2h 10m', genre: 'Fantasy · Drama', match: 96, trailer: 'sS6ksY8xWCY', image: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?auto=format&fit=crop&w=900&q=85', blurb: 'A fearless quest through a land of myth, temptation, and strange beauty.', tint: '#18262a' },
  { title: 'Past Lives', year: '2023', runtime: '1h 46m', genre: 'Romance · Drama', match: 93, trailer: 'kA244xewjcI', image: 'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=900&q=85', blurb: 'Two childhood friends reunite for one week in New York, and everything is left unsaid.', tint: '#362927' },
  { title: 'Perfect Days', year: '2023', runtime: '2h 4m', genre: 'Drama · Slice of life', match: 91, trailer: 'QzZBbX5A1FA', image: 'https://images.unsplash.com/photo-1500534623283-312aade485b7?auto=format&fit=crop&w=900&q=85', blurb: 'A quiet portrait of finding wonder in the rhythm of an ordinary life.', tint: '#272c1f' },
  { title: 'The Worst Person in the World', year: '2021', runtime: '2h 8m', genre: 'Comedy · Drama', match: 89, trailer: 'nPZ7zD5z5X8', image: 'https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=900&q=85', blurb: 'Four years in the life of a young woman navigating the troubled waters of love and career.', tint: '#342629' },
  { title: 'Moonlight', year: '2016', runtime: '1h 51m', genre: 'Drama', match: 87, trailer: '9NJj12tJzqc', image: 'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=900&q=85', blurb: 'A tender, three-part story about identity, family, and the search for connection.', tint: '#1b2841' },
  { title: 'Columbus', year: '2017', runtime: '1h 44m', genre: 'Drama · Indie', match: 86, trailer: '1eO0xL5cY3A', image: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=900&q=85', blurb: 'Two people stranded in a small town find a brief, beautiful understanding.', tint: '#202d2e' },
  { title: 'Arrival', year: '2016', runtime: '1h 56m', genre: 'Sci-fi · Thoughtful', match: 84, trailer: 'tFMo3UJ4B4g', image: 'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?auto=format&fit=crop&w=900&q=85', blurb: 'A linguist works to communicate with visitors from beyond the stars.', tint: '#202934' },
  { title: 'Parasite', year: '2019', runtime: '2h 12m', genre: 'Thriller · Drama', match: 83, trailer: 'SEUXfv87Wpk', image: 'https://images.unsplash.com/photo-1487958449943-2429e8be8625?auto=format&fit=crop&w=900&q=85', blurb: 'A darkly funny collision between two families on opposite sides of the social ladder.', tint: '#292e24' },
  { title: 'Whiplash', year: '2014', runtime: '1h 47m', genre: 'Drama · Music', match: 81, trailer: '7d_jQycdQGo', image: 'https://images.unsplash.com/photo-1516280440614-37939bbacd81?auto=format&fit=crop&w=900&q=85', blurb: 'An ambitious drummer enters a ruthless conservatory where excellence has a price.', tint: '#38231f' },
  { title: 'Spirited Away', year: '2001', runtime: '2h 5m', genre: 'Animation · Fantasy', match: 80, trailer: 'ByXuk9QqQkk', image: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=900&q=85', blurb: 'A young girl enters a world ruled by gods, witches, and spirits.', tint: '#213127' },
]
const movies = [...demoMovies]
const tmdbGenres = { 28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Sci-fi', 53: 'Thriller', 10752: 'War', 37: 'Western' }
const prefOptions = { genres: ['Drama', 'Comedy', 'Thriller', 'Sci-fi', 'Romance', 'Fantasy', 'Animation', 'Documentary', 'Action', 'Horror'], countries: ['United States', 'United Kingdom', 'France', 'South Korea', 'Japan', 'Mexico', 'Spain', 'Italy'], actors: ['Emma Stone', 'Daniel Kaluuya', 'Florence Pugh', 'Oscar Isaac', 'Saoirse Ronan', 'Dev Patel', 'Tilda Swinton', 'Joaquin Phoenix'], directors: ['Greta Gerwig', 'Denis Villeneuve', 'Bong Joon Ho', 'Sofia Coppola', 'Jordan Peele', 'Hayao Miyazaki', 'Christopher Nolan', 'Celine Song'] }
const limits = { genres: 5, countries: 5, actors: 10, directors: 10 }
let state = { view: 'discover', saved: [], disliked: [], decided: [], decidedKeys: [], exposures: {}, recentShown: [], deckMovieKey: null, refined: [], ratings: {}, ratingSignals: {}, discoverySeed: Math.random(), calibrationIndex: 0, calibrated: false, trailerOpen: false, readMoreTitle: null, tonightPickTitle: null, tonightHistory: [], focusedMovieTitle: null, tutorialSeen: false, onboardingStage: 'preferences', prefStep: 0, preferences: { genres: [], countries: [], actors: [], directors: [], region: 'US', ratings: ['G', 'PG', 'PG-13', 'R'], cleanMovies: false }, expandedPrefs: {}, personSearch: { actors: '', directors: '' }, personResults: { actors: [], directors: [] }, genreWeights: {}, model: { weights: {}, bias: 0, samples: 0 }, searchQuery: '', searchResults: [] }
try { state = { ...state, ...JSON.parse(localStorage.getItem('wannawatch-state') || '{}') } } catch {}
state.decided ||= []; state.decidedKeys ||= []; state.refined ||= []; state.ratings ||= {}; state.ratingSignals ||= {}; state.discoverySeed ||= Math.random(); state.preferences ||= { genres: [], countries: [], actors: [], directors: [], region: 'US', ratings: ['G', 'PG', 'PG-13', 'R'], cleanMovies: false }
state.model ||= { weights: {}, bias: 0, samples: 0 }; if (state.model.version !== 2) state.model = { version: 2, weights: {}, bias: 0, samples: 0 }; state.model.weights ||= {}; state.model.samples ||= 0
state.expandedPrefs ||= {}; state.personSearch ||= { actors: '', directors: '' }; state.personResults ||= { actors: [], directors: [] }
state.tonightHistory ||= []
state.exposures ||= {}; state.recentShown ||= []
let swipeStart = null; let feedbackLock = false; let authUser = null; let authLoading = isSupabaseConfigured; let authError = ''; let magicLinkSent = false; let searchLoading = false; let personSearchLoading = false; let catalogLoading = false; let catalogPage = 0; let tonightLoading = false; let tmdbCatalogReady = false
const tmdbKey = import.meta.env.VITE_TMDB_API_KEY; const tmdbReadToken = import.meta.env.VITE_TMDB_READ_ACCESS_TOKEN; const app = document.querySelector('#app'); const icons = { spark: '✦' }
const gestureIcons = {
  want: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.5h11v17l-5.5-3.7-5.5 3.7z"/><path d="M12 7v6M9 10h6"/></svg>',
  pass: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  'seen-like': '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 5.7a5.4 5.4 0 0 0-7.7 0L12 6.8l-1.1-1.1a5.4 5.4 0 0 0-7.7 7.7L12 22l8.8-8.6a5.4 5.4 0 0 0 0-7.7z"/></svg>',
  'seen-dislike': '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 3v11M7 14H4.8A2.8 2.8 0 0 1 2 11.2l1.2-5.4A3.6 3.6 0 0 1 6.7 3H17v11h-4l-1 5.1a2 2 0 0 1-2 1.6c-.9 0-1.7-.7-1.7-1.6V14zM17 3h4v11h-4"/></svg>'
}
const saveState = () => localStorage.setItem('wannawatch-state', JSON.stringify(state)); const truncate = (text, max = 125) => (text || '').length > max ? `${text.slice(0, max).trimEnd()}…` : (text || '')
const movieKey = movieIdentity
const stableNoise = movie => { let hash = 0; const text = `${movieKey(movie)}:${state.discoverySeed}`; for (let i = 0; i < text.length; i++) hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0; return Math.abs(hash % 1000) / 1000 }
const catalogMovies = () => tmdbCatalogReady ? movies.filter(movie => movie.tmdbId) : movies
const availableMovies = () => {
  const ranked = diverseRank(catalogMovies().filter(movie => !isExcluded(movie, state)), recommendationScore, state.recentShown, 40)
  const pinned = state.deckMovieKey && catalogMovies().find(movie => movieKey(movie) === state.deckMovieKey && !state.decidedKeys.includes(movieKey(movie)) && !state.ratings[movieKey(movie)] && !state.ratings[movieTitleKey(movie)] && !state.saved.includes(movie.title))
  return pinned ? [pinned, ...ranked] : ranked
}
function currentMovie() {
  const focused = state.focusedMovieTitle && movies.find(movie => movie.title === state.focusedMovieTitle)
  if (focused) return focused
  const pinned = state.deckMovieKey && catalogMovies().find(movie => movieKey(movie) === state.deckMovieKey && !state.decidedKeys.includes(movieKey(movie)) && !state.ratings[movieKey(movie)] && !state.ratings[movieTitleKey(movie)] && !state.saved.includes(movie.title))
  if (pinned) return pinned
  const next = availableMovies()[0] || null
  if (next) { state.deckMovieKey = movieKey(next); state.exposures[state.deckMovieKey] = Date.now(); state.exposures[movieTitleKey(next)] = Date.now(); state.recentShown.push({ title: next.title, genre: next.genre }); state.recentShown = state.recentShown.slice(-10); saveState() }
  return next
}
const movieThemes = { Drama: ['#c94e45', '#2b0e12', '#100608'], Comedy: ['#e7a23b', '#30200a', '#100b04'], Thriller: ['#7d6bd6', '#17102f', '#080510'], 'Sci-fi': ['#4ea7d8', '#0c2635', '#061016'], Romance: ['#e56b9a', '#321022', '#11060c'], Fantasy: ['#8e70d8', '#1d1238', '#090510'], Animation: ['#53c7a6', '#0c3028', '#05120f'], Documentary: ['#8cae82', '#182818', '#090e09'], Action: ['#df5f3f', '#32130d', '#100604'], Horror: ['#b33a54', '#260a16', '#0d0308'] }
function applyMovieTheme() { app.style.setProperty('--theme-accent', '#e50914'); app.style.setProperty('--theme-glow', '#3b0b0f'); app.style.setProperty('--theme-deep', '#080506') }
function movieFeatures(movie) {
  const genres = (movie.genre || '').split(' · ').filter(Boolean)
  const year = Number(movie.year) || 2000
  const currentYear = new Date().getFullYear()
  const features = { rating: Math.min(1, Number(movie.vote_average || movie.match / 10 || 0) / 10), popularity: Math.min(1, Math.log1p(Number(movie.popularity || 0)) / 8), recency: Math.max(0, 1 - (currentYear - year) / 80) }
  genres.forEach(genre => { features[`genre:${genre}`] = 1 })
  ;(movie.countries || []).forEach(country => { features[`country:${country}`] = 1 })
  ;(movie.actors || []).slice(0, 5).forEach(actor => { features[`actor:${actor}`] = 1 })
  ;(movie.directors || []).forEach(director => { features[`director:${director}`] = 1 })
  return features
}
function sigmoid(value) { return 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, value)))) }
function modelPrediction(movie) {
  const features = movieFeatures(movie)
  const total = Object.entries(features).reduce((sum, [key, value]) => sum + value * (state.model.weights[key] || 0), state.model.bias || 0)
  return sigmoid(total)
}
function trainModel(movie, label) {
  if (!movie || label === null || label === undefined) return
  const features = movieFeatures(movie)
  const prediction = modelPrediction(movie)
  const error = Number(label) - prediction
  const learningRate = 0.12 / Math.sqrt(1 + (state.model.samples || 0) / 25)
  Object.entries(features).forEach(([key, value]) => { state.model.weights[key] = Math.max(-3, Math.min(3, (state.model.weights[key] || 0) * (1 - learningRate * 0.003) + learningRate * error * value)) })
  state.model.bias = Math.max(-3, Math.min(3, (state.model.bias || 0) + learningRate * error))
  state.model.samples = (state.model.samples || 0) + 1
}
function learnedScore(movie) { return modelPrediction(movie) * 100 }
function recommendationScore(movie) { const genres = (movie.genre || '').split(' · '); const prefs = state.preferences || {}; const learned = genres.reduce((n, g) => n + (state.genreWeights?.[g] || 0), 0) * 5; const explicitGenres = genres.reduce((n, g) => n + (prefs.genres?.includes(g) ? 16 : 0), 0); const countryMatch = (movie.countries || []).some(country => prefs.countries?.includes(country)) ? 18 : 0; const actorMatches = (movie.actors || []).filter(actor => prefs.actors?.includes(actor)).length; const directorMatches = (movie.directors || []).filter(director => prefs.directors?.includes(director)).length; const peopleMatch = actorMatches * 14 + directorMatches * 20; const quality = (movie.vote_average || movie.match / 10 || 0) * 2.2; const confidence = Math.min(8, Math.log10((movie.vote_count || 1) + 1) * 2); const exploration = stableNoise(movie) * 12; const baseline = learned + explicitGenres + countryMatch + peopleMatch + quality + confidence + exploration; const mlConfidence = Math.min(0.55, (state.model.samples || 0) / 40); return baseline + mlConfidence * (learnedScore(movie) - 50) }
function learnFrom(movie, action) { state.genreWeights ||= {}; const delta = { 'seen-like': 3, want: 1, pass: -1, 'seen-dislike': -3, like: 2, dislike: -2 }[action] || 0; (movie.genre || '').split(' · ').forEach(g => { state.genreWeights[g] = Math.max(-5, Math.min(5, (state.genreWeights[g] || 0) + delta)) }) }
function modelLabel(action) { return ['seen-like', 'want', 'like'].includes(action) ? 1 : ['pass', 'seen-dislike', 'dislike'].includes(action) ? 0 : null }
async function movieForTonight() {
  const visible = currentMovie()
  const score = movie => tonightFitScore(movie, state, modelPrediction(movie))
  const candidates = () => catalogMovies().filter(movie => !isExcluded(movie, state) && !sameMovie(movie, visible) && !state.tonightHistory.includes(movieKey(movie)) && !state.tonightHistory.includes(movieTitleKey(movie)))
  if (!candidates().length) await loadTMDBMovies()
  const shortlist = candidates().sort((a, b) => score(b) - score(a)).slice(0, 8)
  await Promise.all(shortlist.map(enrichProviders))
  return pickTonight(shortlist, state, visible, score)
}
function authHeaders() { return tmdbReadToken ? { Authorization: `Bearer ${tmdbReadToken}`, accept: 'application/json' } : {} }
function tmdbUrl(path, params = {}) { const query = new URLSearchParams({ language: 'en-US', region: state.preferences?.region || 'US', include_adult: 'false', ...params }); if (!tmdbReadToken) query.set('api_key', tmdbKey); return `https://api.themoviedb.org/3${path}?${query}` }
function mapMovie(movie) { return { tmdbId: movie.id, adult: movie.adult === true, title: movie.title, year: (movie.release_date || '').slice(0, 4), runtime: 'Feature film', genre: (movie.genre_ids || []).slice(0, 3).map(id => tmdbGenres[id]).filter(Boolean).join(' · ') || 'Movie', countries: movie.countries || [], actors: movie.actors || [], directors: movie.directors || [], popularity: movie.popularity || 0, match: Math.min(99, Math.round((movie.vote_average || 0) * 10)), vote_average: movie.vote_average || 0, vote_count: movie.vote_count || 0, trailer: '', providers: [], providerLink: '', review: '', detailsLoaded: false, image: movie.poster_path ? `https://image.tmdb.org/t/p/w780${movie.poster_path}` : demoMovies[0].image, blurb: movie.overview || 'A film selected for your personal discovery queue.', tint: '#202526' } }
function directProviderUrl(providerName, title, fallback) {
  const name = providerName.toLowerCase()
  const query = encodeURIComponent(title)
  if (name.includes('netflix')) return `https://www.netflix.com/search?q=${query}`
  if (name.includes('amazon') || name.includes('prime video')) return `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${query}`
  if (name.includes('disney')) return `https://www.disneyplus.com/search?q=${query}`
  if (name.includes('hulu')) return `https://www.hulu.com/search?q=${query}`
  if (name.includes('max') || name.includes('hbo')) return `https://play.max.com/search?q=${query}`
  if (name.includes('apple')) return `https://tv.apple.com/us/search?term=${query}`
  if (name.includes('paramount')) return `https://www.paramountplus.com/search/?q=${query}`
  if (name.includes('peacock')) return `https://www.peacocktv.com/search?q=${query}`
  if (name.includes('starz')) return `https://www.starz.com/us/en/browse/search?q=${query}`
  if (name.includes('tubi')) return `https://tubitv.com/search/${query}`
  if (name.includes('youtube')) return `https://www.youtube.com/results?search_query=${query}%20movie`
  if (name.includes('philo')) return `https://www.philo.com/search?q=${query}`
  if (name.includes('crunchyroll')) return `https://www.crunchyroll.com/search?q=${query}`
  if (name.includes('plex')) return `https://watch.plex.tv/search?q=${query}`
  return fallback
}
async function enrichProviders(movie) { if (!movie.tmdbId || movie.detailsLoading || movie.detailsLoaded || (!tmdbKey && !tmdbReadToken)) return; movie.detailsLoading = true; try { const [providerResponse, videoResponse, reviewResponse, detailResponse, creditsResponse] = await Promise.all([fetch(tmdbUrl(`/movie/${movie.tmdbId}/watch/providers`), { headers: authHeaders() }), fetch(tmdbUrl(`/movie/${movie.tmdbId}/videos`), { headers: authHeaders() }), fetch(tmdbUrl(`/movie/${movie.tmdbId}/reviews`, { page: '1' }), { headers: authHeaders() }), fetch(tmdbUrl(`/movie/${movie.tmdbId}`), { headers: authHeaders() }), fetch(tmdbUrl(`/movie/${movie.tmdbId}/credits`), { headers: authHeaders() })]); const data = await providerResponse.json(); const videos = await videoResponse.json(); const reviews = await reviewResponse.json(); const details = await detailResponse.json(); const credits = await creditsResponse.json(); const region = data.results?.[state.preferences?.region || 'US']; movie.providerLink = region?.link || `https://www.themoviedb.org/movie/${movie.tmdbId}/watch?locale=${state.preferences?.region || 'US'}`; movie.providers = [...(region?.flatrate || []), ...(region?.free || []), ...(region?.ads || [])].slice(0, 4).map(p => ({ name: p.provider_name, logo: p.logo_path ? `https://image.tmdb.org/t/p/w92${p.logo_path}` : '', link: directProviderUrl(p.provider_name, movie.title, movie.providerLink) })); movie.trailer = (videos.results || []).find(v => v.site === 'YouTube' && v.type === 'Trailer' && v.official)?.key || (videos.results || []).find(v => v.site === 'YouTube' && v.type === 'Trailer')?.key || ''; movie.review = (reviews.results || []).find(review => review.content?.trim())?.content?.replace(/\s+/g, ' ').trim() || ''; movie.countries = (details.production_countries || []).map(country => country.name); movie.actors = (credits.cast || []).slice(0, 12).map(person => person.name); movie.directors = (credits.crew || []).filter(person => person.job === 'Director').map(person => person.name); movie.popularity = details.popularity || movie.popularity || 0; movie.detailsLoaded = true } catch {} finally { movie.detailsLoading = false } }
async function loadTMDBMovies() {
  if ((!tmdbKey && !tmdbReadToken) || catalogLoading) return
  catalogLoading = true
  try {
    const preferredGenreIds = Object.entries(tmdbGenres).filter(([, name]) => state.preferences?.genres?.includes(name)).map(([id]) => id).join('|')
    const offset = catalogPage++ * 2
    const requests = [
      ...[1, 2, 3].map(page => ({ sort_by: 'popularity.desc', page: page + offset })),
      ...[1, 2].map(page => ({ sort_by: 'vote_average.desc', page: page + offset, 'vote_count.gte': '250' })),
      ...[1, 2].map(page => ({ sort_by: 'primary_release_date.desc', page: page + offset })),
      ...(preferredGenreIds ? [1, 2].map(page => ({ sort_by: 'popularity.desc', page: page + offset, with_genres: preferredGenreIds })) : [])
    ]
    const pages = await Promise.all(requests.map(params => fetch(tmdbUrl('/discover/movie', { 'vote_count.gte': '75', ...params, page: String(params.page) }), { headers: authHeaders() }).then(response => response.ok ? response.json() : { results: [] })))
    const remote = pages.flatMap(page => page.results || []).filter(movie => !movie.adult && movie.poster_path).map(mapMovie)
    remote.forEach(movie => {
      const old = movies.findIndex(existing => sameMovie(existing, movie))
      if (old < 0) { movies.push(movie); return }
      const previous = movies[old]
      if (state.deckMovieKey === movieKey(previous)) state.deckMovieKey = movieKey(movie)
      movies[old] = previous.detailsLoaded ? { ...movie, providers: previous.providers, providerLink: previous.providerLink, trailer: previous.trailer, review: previous.review, countries: previous.countries, actors: previous.actors, directors: previous.directors, detailsLoaded: true } : { ...previous, ...movie }
    })
    if (remote.length && !tmdbCatalogReady) {
      tmdbCatalogReady = true
      if (state.deckMovieKey && !catalogMovies().some(movie => movieKey(movie) === state.deckMovieKey)) state.deckMovieKey = null
      render()
    } else if (document.querySelector('.empty-page') || (!state.calibrated && document.querySelector('.calibration-deck'))) render()
  } catch (error) { console.warn('TMDB unavailable; using demo catalog.', error) }
  finally { catalogLoading = false }
}
function maybeRefillCatalog() { if (availableMovies().length < 12) void loadTMDBMovies() }
async function searchTMDB(query) { if (!query.trim() || (!tmdbKey && !tmdbReadToken)) return; searchLoading = true; render(); try { const response = await fetch(tmdbUrl('/search/movie', { query: query.trim(), page: '1' }), { headers: authHeaders() }); state.searchResults = (await response.json()).results.filter(m => !m.adult).slice(0, 12).map(mapMovie); await Promise.all(state.searchResults.map(enrichProviders)); saveState() } catch { state.searchResults = [] } finally { searchLoading = false; render() } }
async function searchPeople(type) { const query = state.personSearch[type]?.trim(); if (!query || (!tmdbKey && !tmdbReadToken)) return; personSearchLoading = true; render(); try { const response = await fetch(tmdbUrl('/search/person', { query, page: '1' }), { headers: authHeaders() }); const data = await response.json(); state.personResults[type] = (data.results || []).filter(person => person.name).slice(0, 8).map(person => ({ id: person.id, name: person.name, department: person.known_for_department || type.slice(0, -1) })); saveState() } catch { state.personResults[type] = [] } finally { personSearchLoading = false; render() } }
function header() { return `<header class="topbar"><button class="brand" data-view="discover" aria-label="WannaWatch home"><img class="brand-logo-mark" src="/assets/wannawatch-mark.png" alt=""><img class="brand-wordmark" src="/assets/wannawatch-wordmark-white.png" alt="WannaWatch"></button><nav><button class="nav-btn ${state.view === 'discover' ? 'active' : ''}" data-view="discover">Discover</button><button class="nav-btn ${state.view === 'search' ? 'active' : ''}" data-view="search">Search</button><button class="nav-btn ${state.view === 'watchlist' ? 'active' : ''}" data-view="watchlist">Watchlist <span class="count">${state.saved.length}</span></button></nav><button class="movie-tonight" data-action="movie-tonight"><span class="tonight-icon" aria-hidden="true"></span><span>Movie for tonight</span></button></header>` }
function providerClass(name) { return `provider-${String(name || 'service').toLowerCase().replace(/[^a-z0-9]+/g, '-')}` }
function providerLinks(movie) { return (movie.providers || []).map(p => typeof p === 'string' ? { name: p, link: movie.providerLink || `https://www.themoviedb.org/movie/${movie.tmdbId || ''}/watch?locale=${state.preferences?.region || 'US'}` } : p) }
function card(movie) {
  const expanded = state.readMoreTitle === movie.title
  const providers = providerLinks(movie)
  const key = movieKey(movie)
  const userRating = state.ratings[key] || 0
  const voteLabel = movie.vote_count ? Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(movie.vote_count) : 'new'
  const rating = `<div class="movie-proof"><div class="tmdb-score"><b>★ ${(movie.vote_average || movie.match / 10 || 0).toFixed(1)}</b><span>TMDB · ${voteLabel}</span></div><div class="quick-rating" aria-label="Your rating"><span>Your rating</span><div>${[1, 2, 3, 4, 5].map(value => `<button class="rating-star ${value <= userRating ? 'selected' : ''}" data-user-rating="${value}" aria-label="Rate ${value} out of 5">★</button>`).join('')}</div></div></div>`
  const review = movie.review ? `<p class="review-snippet">“${truncate(movie.review, 95)}” <span>TMDB review</span></p>` : ''
  const trailer = state.trailerOpen && movie.trailer
    ? `<div class="trailer"><button class="trailer-close" data-action="trailer" aria-label="Close trailer">×</button><iframe src="https://www.youtube.com/embed/${movie.trailer}?rel=0&autoplay=1" title="Trailer of ${movie.title}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`
    : ''
  const tonightBadge = state.tonightPickTitle === movie.title ? '<div class="tonight-pick-card"><span>✦ TONIGHT\'S PICK</span><button data-action="clear-tonight" aria-label="Clear tonight\'s pick">×</button></div>' : ''
  const synopsis = movie.blurb || ''
  const needsReadMore = synopsis.length > 125
  const trailerButton = movie.trailer ? `<button class="trailer-toggle" data-action="trailer" aria-label="${state.trailerOpen ? 'Close' : 'Watch'} trailer for ${movie.title}">${state.trailerOpen ? '× Close' : '▶ Trailer'}</button>` : ''
  return `<article class="movie-card" style="--tint:${movie.tint || '#202526'}">${tonightBadge}<div class="gesture-preview" aria-hidden="true"><strong>→</strong><span>WATCHLIST</span><small>Want to see it</small></div><div class="poster-wrap"><img class="poster" src="${movie.image}" alt="${movie.title} poster"><div class="poster-shade"></div><div class="match">✦ ${movie.match}% match</div><button class="card-save ${state.saved.includes(movie.title) ? 'saved' : ''}" data-action="save" aria-label="Save ${movie.title}">${state.saved.includes(movie.title) ? '♥' : '＋'}</button><div class="card-caption"><div class="eyebrow">WannaWatch pick</div><div class="card-title-row"><h2>${movie.title}</h2>${trailerButton}</div><p class="card-meta">${movie.year} <span>·</span> ${movie.runtime} <span>·</span> ${movie.genre}</p><div class="card-description ${expanded ? 'expanded' : ''}"><p class="card-synopsis">${expanded ? synopsis : truncate(synopsis)}</p>${needsReadMore ? `<button class="read-more" data-action="read-more">${expanded ? 'Show less' : 'Read more'}</button>` : ''}</div>${review}${providers.length ? `<div class="providers"><span>See in</span>${providers.map(p => `<a class="provider-link ${providerClass(p.name)}" href="${p.link}" target="_blank" rel="noreferrer" aria-label="See in ${p.name}">${p.logo ? `<img src="${p.logo}" alt="">` : '▶'}<small>${p.name}</small></a>`).join('')}</div>` : ''}${rating}</div></div>${trailer}</article>`
}
function discover() { const movie = currentMovie(); if (!movie) return `${header()}<main class="main empty-page"><p class="kicker">YOUR POOL IS CLEAR</p><h1>Nothing new<br><em>for now.</em></h1><p class="empty-copy">You have rated everything currently available. Search for a film or keep refining your taste.</p><button class="primary" data-view="search">Search a film <span>→</span></button></main>${mobileNav()}`; const nextMovie = availableMovies()[1]; const guide = state.tutorialSeen ? '' : `<div class="swipe-guide four-way-guide" data-action="dismiss-guide"><div class="guide-compass"><span>${gestureIcons['seen-like']}<small>Seen & liked</small></span><span>${gestureIcons.pass}<small>Pass</small></span><b>☝</b><span>${gestureIcons.want}<small>Watchlist</small></span><span>${gestureIcons['seen-dislike']}<small>Seen & disliked</small></span></div><strong>Four directions. One gesture.</strong><span>Move the card to preview the action before you let go.</span><button>Try it</button></div>`; return `${header()}<main class="main discover-main"><section class="deck-area">${nextMovie ? `<div class="next-card"><img src="${nextMovie.image}" alt=""><div>${nextMovie.title}</div></div>` : ''}<div class="stack-back stack-one"></div><div class="stack-back stack-two"></div>${card(movie)}${guide}</section></main>${mobileNav()}` }
function searchView() { const results = state.searchResults || []; return `${header()}<main class="main search-page"><div class="search-bar"><span>⌕</span><input id="search-input" value="${state.searchQuery || ''}" placeholder="Search movies"><button data-action="search">Search</button></div>${searchLoading ? '<p class="muted">Finding films…</p>' : results.length ? `<div class="search-results">${results.map(m => `<button class="search-result" data-search-title="${m.title}"><img src="${m.image}" alt=""><span><strong>${m.title}</strong><small>${m.year} · ${m.genre}</small></span><b>›</b></button>`).join('')}</div><p class="search-hint">Tap a film to open its card, trailer, and where-to-watch links.</p>` : '<div class="search-empty"><span>✦</span><h1>Find your<br><em>next movie.</em></h1><p>Search the TMDB catalog, rate a film, or save it for movie night.</p></div>'}</main>${mobileNav()}` }
function peopleSearchMarkup(type) { const label = type === 'actors' ? 'actor' : 'director'; return `<div class="person-search"><input data-person-search="${type}" value="${state.personSearch[type] || ''}" placeholder="Search ${label}s"><button data-person-search-submit="${type}">${personSearchLoading ? '…' : 'Search'}</button></div>${state.personResults[type]?.length ? `<div class="person-results">${state.personResults[type].map(person => `<button class="person-result ${state.preferences[type].includes(person.name) ? 'selected' : ''}" data-person-choice="${type}" data-person-name="${person.name}">${person.name}<small>${person.department}</small></button>`).join('')}</div>` : ''}` }
function preferenceGroupMarkup(type, p) { const expanded = Boolean(state.expandedPrefs[type]); const selected = p[type] || []; const options = expanded ? [...new Set([...selected, ...prefOptions[type]])] : selected; const search = expanded && ['actors', 'directors'].includes(type) ? peopleSearchMarkup(type) : ''; return `<div class="pref-group"><div class="pref-label"><strong>${type[0].toUpperCase() + type.slice(1)}</strong><small>${selected.length}/${limits[type]}</small></div><div class="pref-chips">${options.length ? options.map(value => `<button class="pref-chip ${selected.includes(value) ? 'selected' : ''}" data-pref="${type}" data-value="${value}">${value}</button>`).join('') : '<span class="pref-empty">Nothing selected yet</span>'}${!expanded ? '<button class="pref-add" data-pref-add="' + type + '">＋ Add</button>' : ''}</div>${search}</div>` }
function preferencesMarkup() { const p = state.preferences; const types = ['genres', 'countries', 'actors', 'directors']; return `<section class="preferences"><div class="preference-head"><p class="kicker">PERSONALIZE YOUR FEED</p><h2>Settings</h2><p>Shape the movies you see. Your choices update the recommendation model and streaming results.</p></div>${types.map(type => preferenceGroupMarkup(type, p)).join('')}<div class="pref-group"><div class="pref-label"><strong>Content rating</strong><small>What can appear</small></div><div class="pref-chips">${['G', 'PG', 'PG-13', 'R'].map(r => `<button class="pref-chip ${p.ratings.includes(r) ? 'selected' : ''}" data-rating="${r}">${r}</button>`).join('')}</div><label class="toggle-row"><input type="checkbox" data-clean ${p.cleanMovies ? 'checked' : ''}><span>Clean movies only</span></label></div><div class="pref-group"><div class="pref-label"><strong>Streaming region</strong><small>Used for availability</small></div><select class="region-select" data-region><option value="US" ${p.region === 'US' ? 'selected' : ''}>United States</option><option value="CA" ${p.region === 'CA' ? 'selected' : ''}>Canada</option><option value="MX" ${p.region === 'MX' ? 'selected' : ''}>Mexico</option><option value="GB" ${p.region === 'GB' ? 'selected' : ''}>United Kingdom</option></select></div><button class="primary" data-action="save-preferences">Update my feed <span>→</span></button></section>` }
function preferencesOnboarding() { const type = ['genres', 'countries', 'actors', 'directors'][state.prefStep]; const title = state.prefStep === 0 ? 'What do you<br><em>love watching?</em>' : `Who and where<br><em>do you love?</em>`; const search = ['actors', 'directors'].includes(type) ? peopleSearchMarkup(type) : ''; return `<div class="onboarding preference-onboarding"><div class="onboard-top"><button class="brand onboarding-brand" data-view="discover" aria-label="WannaWatch home"><img class="brand-logo-mark" src="/assets/wannawatch-mark.png" alt=""><img class="brand-wordmark" src="/assets/wannawatch-wordmark-white.png" alt="WannaWatch"></button><button class="skip" data-action="skip-preferences">Skip for now</button></div><div class="pref-onboard-card"><p class="kicker">MAKE IT PERSONAL · ${state.prefStep + 1} OF 4</p><h1>${title}</h1><p class="onboard-copy">Pick up to ${limits[type]} ${type}. Your choices help us make the first recommendations feel like yours.</p>${search}<div class="pref-chips onboarding-chips">${prefOptions[type].map(value => `<button class="pref-chip ${state.preferences[type].includes(value) ? 'selected' : ''}" data-pref="${type}" data-value="${value}">${value}</button>`).join('')}</div><div class="pref-onboard-footer"><span>${state.preferences[type].length} selected</span><button class="primary" data-pref-step="${state.prefStep + 1}">${state.prefStep === 3 ? 'Start swiping' : 'Continue'} <span>→</span></button></div></div></div>` }
function watchlist() { const saved = movies.filter(m => state.saved.includes(m.title)); return `${header()}<main class="main list-page"><section class="page-title"><p class="kicker">YOUR PERSONAL SHELF</p><h1>Watchlist<span class="dot">.</span></h1><p>${saved.length ? `${saved.length} films waiting for your next movie night.` : 'Nothing here yet. Save a film with the + button.'}</p></section><div class="saved-grid">${saved.map(m => `<article class="saved-card"><img src="${m.image}" alt="${m.title}"><div><span class="eyebrow">${m.match}% match</span><h3>${m.title}</h3><p>${m.year} · ${m.genre}</p></div><button data-action="remove" data-title="${m.title}">×</button></article>`).join('')}</div>${!saved.length ? '<button class="primary" data-view="discover">Find a film <span>→</span></button>' : ''}</main>${mobileNav()}` }
function profile() { return `${header()}<main class="main profile-page"><section class="profile-hero"><div class="big-avatar">A</div><div><p class="kicker">YOUR CINEMATIC DNA</p><h1>Alex<span class="dot">.</span></h1><p class="muted">Your profile learns with every swipe.</p></div></section><div class="taste-grid"><div><span class="eyebrow">FILMS DISCOVERED</span><strong>${state.decided.length}</strong><p class="muted">and counting</p></div><div><span class="eyebrow">WATCHLIST</span><strong>${state.saved.length}</strong><p class="muted">for later</p></div></div>${preferencesMarkup()}<button class="secondary" data-action="reset">Reset taste profile</button></main>${mobileNav()}` }
function onboarding() { const movie = availableMovies()[0] || movies[state.calibrationIndex % movies.length]; const nextMovie = availableMovies()[1]; const guide = state.tutorialSeen ? '' : `<div class="swipe-guide four-way-guide" data-action="dismiss-guide"><div class="guide-compass"><span>${gestureIcons['seen-like']}<small>Seen & liked</small></span><span>${gestureIcons.pass}<small>Pass</small></span><b>☝</b><span>${gestureIcons.want}<small>Watchlist</small></span><span>${gestureIcons['seen-dislike']}<small>Seen & disliked</small></span></div><strong>Four directions. One gesture.</strong><span>Move the card to preview the action before you let go.</span><button>Try it</button></div>`; return `<div class="onboarding"><div class="onboard-top"><button class="brand onboarding-brand" data-view="discover" aria-label="WannaWatch home"><img class="brand-logo-mark" src="/assets/wannawatch-mark.png" alt=""><img class="brand-wordmark" src="/assets/wannawatch-wordmark-white.png" alt="WannaWatch"></button><button class="skip" data-action="finish-calibration">Skip calibration</button></div><div class="onboard-body"><p class="kicker">CALIBRATING YOUR TASTE · ${Math.min(state.calibrationIndex + 1, 10)} OF 10</p><h1>Tell us what<br><em>you love.</em></h1><p class="onboard-copy">Swipe through at least 10 films to build your profile. Stop whenever you want, or keep going for finer calibration.</p><section class="deck-area calibration-deck">${nextMovie ? `<div class="next-card"><img src="${nextMovie.image}" alt=""><div>${nextMovie.title}</div></div>` : ''}${card(movie)}${guide}</section><div class="progress"><span style="width:${Math.min(100, (state.calibrationIndex / 10) * 100)}%"></span></div></div></div>` }
function mobileNav() { return `<nav class="mobile-nav"><button class="${state.view === 'discover' ? 'active' : ''}" data-view="discover"><span>✦</span>Discover</button><button class="${state.view === 'search' ? 'active' : ''}" data-view="search"><span>⌕</span>Search</button><button class="${state.view === 'watchlist' ? 'active' : ''}" data-view="watchlist"><span>♡</span>Watchlist</button><button class="${state.view === 'profile' ? 'active' : ''}" data-view="profile"><span>◯</span>Profile</button></nav>` }
function authLoadingScreen() { return `<div class="auth-shell"><div class="auth-loading-brand"><img src="/assets/wannawatch-mark.png" alt=""><img src="/assets/wannawatch-wordmark-white.png" alt="WannaWatch"></div><p class="kicker">YOUR PERSONAL CINEMA CURATOR</p><h1>Finding your<br><em>next favorite.</em></h1></div>` }
function authScreen() { return `<div class="auth-shell"><div class="auth-card"><img class="auth-full-logo auth-card-logo" src="/assets/wannawatch-full.png" alt="WannaWatch"><p class="kicker">YOUR PERSONAL CINEMA CURATOR</p><h1>Let’s find something<br><em>you’ll love.</em></h1><p class="auth-copy">Sign in to save your taste profile, keep your Watchlist, and get recommendations anywhere.</p><button class="oauth-button" data-auth="google"><span class="google-g">G</span>Continue with Google</button><div class="auth-divider"><span>or continue with email</span></div><div class="email-row"><input id="email-input" type="email" placeholder="you@example.com" autocomplete="email"><button data-auth="email">→</button></div>${magicLinkSent ? '<p class="auth-success">Check your inbox for your magic link.</p>' : ''}${authError ? `<p class="auth-error">${authError}</p>` : ''}<p class="auth-legal">By continuing, you agree to WannaWatch’s Terms and Privacy Policy.</p></div></div>` }
function hydrateCurrentMovie() { const movie = currentMovie(); if (!movie?.tmdbId || movie.detailsLoaded || movie.detailsLoading) return; const key = movieKey(movie); enrichProviders(movie).then(() => { if (movieKey(currentMovie() || {}) === key) render() }) }
function rateCurrentMovie(value) { const movie = currentMovie(); if (!movie) return; const key = movieKey(movie); const previousSignal = state.ratingSignals[key] || 0; const nextSignal = value - 3; const delta = nextSignal - previousSignal; state.ratings[key] = value; state.ratingSignals[key] = nextSignal; state.genreWeights ||= {}; (movie.genre || '').split(' · ').forEach(genre => { state.genreWeights[genre] = (state.genreWeights[genre] || 0) + delta }); if (value >= 4 || value <= 2) trainModel(movie, value >= 4 ? 1 : 0); upsertMovie(movie); recordInteraction({ tmdbId: movie.tmdbId, action: value >= 4 ? 'loved' : value <= 2 ? 'hated' : 'unknown' }); state.deckMovieKey = null; state.focusedMovieTitle = null; state.tonightPickTitle = null; saveState(); refreshDeck(); maybeRefillCatalog() }
function bindRatings() { document.querySelectorAll('[data-user-rating]').forEach(button => { button.onclick = event => { event.stopPropagation(); rateCurrentMovie(Number(button.dataset.userRating)) } }) }
function refreshDeck() {
  const deck = document.querySelector('.deck-area')
  const movie = currentMovie()
  if (!deck || !movie) { render(); return }
  const nextMovie = availableMovies()[1]
  const guide = state.tutorialSeen ? '' : `<div class="swipe-guide four-way-guide" data-action="dismiss-guide"><div class="guide-compass"><span>${gestureIcons['seen-like']}<small>Seen & liked</small></span><span>${gestureIcons.pass}<small>Pass</small></span><b>☝</b><span>${gestureIcons.want}<small>Watchlist</small></span><span>${gestureIcons['seen-dislike']}<small>Seen & disliked</small></span></div><strong>Four directions. One gesture.</strong><span>Move the card to preview the action before you let go.</span><button>Try it</button></div>`
  const stack = state.calibrated ? '<div class="stack-back stack-one"></div><div class="stack-back stack-two"></div>' : ''
  deck.innerHTML = `${nextMovie ? `<div class="next-card"><img src="${nextMovie.image}" alt=""><div>${nextMovie.title}</div></div>` : ''}${stack}${card(movie)}${guide}`
  deck.querySelector('.movie-card')?.classList.add('card-enter')
  bind(); bindRatings(); hydrateCurrentMovie()
}
function render() { const view = authLoading ? authLoadingScreen() : isSupabaseConfigured && !authUser ? authScreen() : !state.calibrated ? state.onboardingStage === 'preferences' ? preferencesOnboarding() : onboarding() : state.view === 'watchlist' ? watchlist() : state.view === 'profile' ? profile() : state.view === 'search' ? searchView() : discover(); applyMovieTheme(); app.innerHTML = view; bind(); bindRatings(); if ((!state.calibrated || state.view === 'discover') && !authLoading) hydrateCurrentMovie() }
function interactionRecord(action) { return action === 'want' ? 'watchlist' : action === 'seen-like' ? 'loved' : action === 'seen-dislike' ? 'hated' : 'unknown' }
function advance(action) { const movie = currentMovie(); if (!movie) return; trainModel(movie, modelLabel(action)); learnFrom(movie, action); if (!state.decided.includes(movie.title)) state.decided.push(movie.title); if (!state.decidedKeys.includes(movieKey(movie))) state.decidedKeys.push(movieKey(movie)); upsertMovie(movie); if (action === 'want' && !state.saved.includes(movie.title)) { state.saved.push(movie.title); addToWatchlist(movie.tmdbId) } if (action === 'pass' && !state.disliked.includes(movie.title)) state.disliked.push(movie.title); recordInteraction({ tmdbId: movie.tmdbId, action: interactionRecord(action) }); state.deckMovieKey = null; state.focusedMovieTitle = null; state.tonightPickTitle = null; state.trailerOpen = false; state.readMoreTitle = null; saveState(); refreshDeck(); maybeRefillCatalog() }
function feedback(action) { if (feedbackLock) return; const deck = document.querySelector('.deck-area'); const el = deck?.querySelector('.movie-card'); if (!el) return; const data = { want: ['want', gestureIcons.want, 'WATCHLIST', 'translateX(125vw) rotate(32deg)'], pass: ['pass', gestureIcons.pass, 'PASS', 'translateX(-125vw) rotate(-32deg)'], 'seen-like': ['seen-like', gestureIcons['seen-like'], 'LOVED IT', 'translateY(-115vh) rotate(7deg)'], 'seen-dislike': ['seen-dislike', gestureIcons['seen-dislike'], 'NOT FOR ME', 'translateY(115vh) rotate(-7deg)'] }[action]; if (!data) return; feedbackLock = true; el.style.transition = 'transform .43s cubic-bezier(.6,0,.9,.45), opacity .43s ease'; el.style.transform = data[3]; el.style.opacity = '0'; const stamp = document.createElement('div'); stamp.className = `swipe-feedback ${data[0]}`; stamp.innerHTML = `<strong>${data[1]}</strong><span>${data[2]}</span>`; deck.appendChild(stamp); setTimeout(() => { feedbackLock = false; advance(action) }, 430) }
function advanceCalibration(action) { const movie = currentMovie(); if (!movie) return; trainModel(movie, modelLabel(action)); learnFrom(movie, action); if (!state.decided.includes(movie.title)) state.decided.push(movie.title); if (!state.decidedKeys.includes(movieKey(movie))) state.decidedKeys.push(movieKey(movie)); upsertMovie(movie); if (action === 'want' && !state.saved.includes(movie.title)) { state.saved.push(movie.title); addToWatchlist(movie.tmdbId) } if (action === 'pass' && !state.disliked.includes(movie.title)) state.disliked.push(movie.title); recordInteraction({ tmdbId: movie.tmdbId, action: interactionRecord(action) }); state.deckMovieKey = null; state.calibrationIndex++; if (state.calibrationIndex >= 10) { state.calibrated = true; state.onboardingStage = 'calibration'; state.view = 'discover'; syncProfile({ onboarding_completed: true, region: state.preferences.region, preferences: state.preferences }) } saveState(); state.calibrated ? render() : refreshDeck(); maybeRefillCatalog() }
function updatePreferenceUI(type) {
  document.querySelectorAll(`[data-pref="${type}"]`).forEach(button => { button.classList.toggle('selected', state.preferences[type].includes(button.dataset.value)) })
  document.querySelectorAll('.pref-group').forEach(group => { const button = group.querySelector(`[data-pref="${type}"]`); if (button) { const count = group.querySelector('.pref-label small'); if (count) count.textContent = `${state.preferences[type].length}/${limits[type]}` } })
  const onboardingCount = document.querySelector('.pref-onboard-footer > span')
  if (onboardingCount && ['genres', 'countries', 'actors', 'directors'].includes(type)) onboardingCount.textContent = `${state.preferences[type].length} selected`
}
function togglePref(type, value) { const values = state.preferences[type] || []; state.preferences[type] = values.includes(value) ? values.filter(v => v !== value) : values.length < limits[type] ? [...values, value] : values; saveState(); updatePreferenceUI(type) }
function bind() {
  document.querySelectorAll('[data-view]').forEach(el => { el.onclick = () => { state.view = el.dataset.view; state.trailerOpen = false; render() } })
  document.querySelectorAll('[data-auth]').forEach(el => { el.onclick = async () => { authError = ''; if (el.dataset.auth === 'google') { const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } }); if (error) { authError = error.message; render() } } else { const email = document.querySelector('#email-input')?.value?.trim(); if (!email) { authError = 'Enter a valid email address.'; render(); return } const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } }); if (error) authError = error.message; else magicLinkSent = true; render() } } })
  document.querySelectorAll('[data-pref]').forEach(el => { el.onclick = () => togglePref(el.dataset.pref, el.dataset.value) })
  document.querySelectorAll('[data-pref-add]').forEach(el => { el.onclick = () => { state.expandedPrefs[el.dataset.prefAdd] = true; saveState(); render() } })
  document.querySelectorAll('[data-person-search]').forEach(el => { el.oninput = () => { state.personSearch[el.dataset.personSearch] = el.value }; el.onkeydown = event => { if (event.key === 'Enter') searchPeople(el.dataset.personSearch) } })
  document.querySelectorAll('[data-person-search-submit]').forEach(el => { el.onclick = () => searchPeople(el.dataset.personSearchSubmit) })
  document.querySelectorAll('[data-person-choice]').forEach(el => { el.onclick = () => { togglePref(el.dataset.personChoice, el.dataset.personName); saveState(); render() } })
  document.querySelectorAll('[data-rating]').forEach(el => { el.onclick = () => { const rating = el.dataset.rating; state.preferences.ratings = state.preferences.ratings.includes(rating) ? state.preferences.ratings.filter(item => item !== rating) : [...state.preferences.ratings, rating]; el.classList.toggle('selected', state.preferences.ratings.includes(rating)); saveState() } })
  document.querySelector('[data-clean]')?.addEventListener('change', event => { state.preferences.cleanMovies = event.target.checked; saveState() })
  document.querySelector('[data-region]')?.addEventListener('change', event => { state.preferences.region = event.target.value; saveState(); loadTMDBMovies() })
  document.querySelectorAll('[data-pref-step]').forEach(el => { el.onclick = () => { const next = Number(el.dataset.prefStep); if (next > 3) { state.onboardingStage = 'calibration'; syncProfile({ region: state.preferences.region, preferences: state.preferences }) } else state.prefStep = next; saveState(); render() } })
  document.querySelectorAll('[data-search-title]').forEach(el => { el.onclick = () => { const movie = state.searchResults.find(item => item.title === el.dataset.searchTitle); if (!movie) return; state.focusedMovieTitle = movie.title; state.view = 'discover'; state.decided = state.decided.filter(title => title !== movie.title); state.decidedKeys = state.decidedKeys.filter(key => key !== movieKey(movie)); if (!movies.some(item => item.title === movie.title)) movies.unshift(movie); saveState(); render() } })
  const runSearch = () => { state.searchQuery = document.querySelector('#search-input')?.value || ''; searchTMDB(state.searchQuery) }
  document.querySelector('[data-action="search"]')?.addEventListener('click', runSearch)
  document.querySelector('#search-input')?.addEventListener('keydown', event => { if (event.key === 'Enter') runSearch() })
  document.querySelectorAll('[data-action]').forEach(el => { el.onclick = () => {
    const action = el.dataset.action
    if (action === 'save') { const movie = currentMovie(); if (movie && !state.saved.includes(movie.title)) { state.saved.push(movie.title); learnFrom(movie, 'like'); upsertMovie(movie); addToWatchlist(movie.tmdbId) } saveState(); render() }
    else if (action === 'trailer') { state.trailerOpen = !state.trailerOpen; render() }
    else if (action === 'movie-tonight') { if (tonightLoading) return; tonightLoading = true; const label = el.innerHTML; el.disabled = true; el.textContent = 'Finding your movie…'; movieForTonight().then(choice => { if (!choice) return; const key = movieKey(choice); if (!state.tonightHistory.includes(key)) state.tonightHistory.push(key); if (!state.tonightHistory.includes(movieTitleKey(choice))) state.tonightHistory.push(movieTitleKey(choice)); state.exposures[key] = Date.now(); state.exposures[movieTitleKey(choice)] = Date.now(); state.deckMovieKey = null; state.focusedMovieTitle = choice.title; state.tonightPickTitle = choice.title; state.view = 'discover'; state.trailerOpen = false; state.readMoreTitle = null; saveState(); render() }).finally(() => { tonightLoading = false; if (el.isConnected) { el.disabled = false; el.innerHTML = label } }) }
    else if (action === 'clear-tonight') { state.tonightPickTitle = null; saveState(); render() }
    else if (action === 'read-more') { state.readMoreTitle = state.readMoreTitle ? null : currentMovie()?.title; render() }
    else if (action === 'dismiss-guide') { state.tutorialSeen = true; saveState(); render() }
    else if (['like', 'dislike', 'skip'].includes(action)) feedback(action)
    else if (action === 'remove') { state.saved = state.saved.filter(title => title !== el.dataset.title); saveState(); render() }
    else if (action === 'reset') { state = { ...state, calibrated: false, onboardingStage: 'preferences', prefStep: 0, calibrationIndex: 0, decided: [], decidedKeys: [], saved: [], ratings: {}, ratingSignals: {}, genreWeights: {}, model: { weights: {}, bias: 0, samples: 0 }, tonightHistory: [], tonightPickTitle: null, discoverySeed: Math.random() }; saveState(); render() }
    else if (action === 'finish-calibration' || action === 'skip-preferences') { if (action === 'skip-preferences') state.onboardingStage = 'calibration'; else state.calibrated = true; state.view = 'discover'; saveState(); render() }
    else if (action === 'save-preferences') { syncProfile({ region: state.preferences.region, preferences: state.preferences }); saveState(); loadTMDBMovies(); render() }
  } })
  enableSwipe()
}
function gestureFor(x, y) {
  if (Math.hypot(x, y) < 18) return null
  if (Math.abs(x) >= Math.abs(y)) return x > 0 ? { action: 'want', icon: gestureIcons.want, label: 'WATCHLIST', detail: 'Want to see it' } : { action: 'pass', icon: gestureIcons.pass, label: 'PASS', detail: 'Not interested' }
  return y < 0 ? { action: 'seen-like', icon: gestureIcons['seen-like'], label: 'LOVED IT', detail: 'Seen & liked' } : { action: 'seen-dislike', icon: gestureIcons['seen-dislike'], label: 'NOT FOR ME', detail: 'Seen & disliked' }
}
function enableSwipe() {
  const surface = document.querySelector('.movie-card')
  if (!surface || feedbackLock) return
  const preview = surface.querySelector('.gesture-preview')
  if (preview) surface.parentElement.appendChild(preview)
  const calibrationMode = !state.calibrated
  const clearDrag = () => { swipeStart = null; surface.classList.remove('dragging', 'gesture-want', 'gesture-pass', 'gesture-seen-like', 'gesture-seen-dislike'); surface.style.transform = ''; surface.style.opacity = ''; preview?.classList.remove('visible', 'gesture-want', 'gesture-pass', 'gesture-seen-like', 'gesture-seen-dislike') }
  surface.addEventListener('pointerdown', event => { if (event.target.closest('button, a, iframe')) return; swipeStart = { x: event.clientX, y: event.clientY }; surface.setPointerCapture(event.pointerId); surface.classList.add('dragging') })
  surface.addEventListener('pointermove', event => {
    if (!swipeStart) return
    const x = event.clientX - swipeStart.x
    const y = event.clientY - swipeStart.y
    const gesture = gestureFor(x, y)
    surface.style.transform = `translate(${x}px,${y * .68}px) rotate(${x / 20}deg)`
    surface.style.opacity = String(Math.max(.72, 1 - Math.hypot(x, y) / 650))
    surface.classList.remove('gesture-want', 'gesture-pass', 'gesture-seen-like', 'gesture-seen-dislike')
    if (gesture && preview) { surface.classList.add(`gesture-${gesture.action}`); preview.classList.remove('gesture-want', 'gesture-pass', 'gesture-seen-like', 'gesture-seen-dislike'); preview.classList.add('visible', `gesture-${gesture.action}`); preview.style.setProperty('--gesture-strength', String(Math.min(1, Math.hypot(x, y) / 105))); preview.innerHTML = `<strong>${gesture.icon}</strong><span>${gesture.label}</span><small>${gesture.detail}</small>` } else preview?.classList.remove('visible', 'gesture-want', 'gesture-pass', 'gesture-seen-like', 'gesture-seen-dislike')
  })
  surface.addEventListener('pointerup', event => {
    if (!swipeStart) return
    const x = event.clientX - swipeStart.x
    const y = event.clientY - swipeStart.y
    const gesture = Math.hypot(x, y) >= 88 ? gestureFor(x, y) : null
    swipeStart = null
    surface.classList.remove('dragging')
    preview?.classList.remove('visible')
    if (!gesture) { clearDrag(); return }
    if (calibrationMode) { const exits = { want: 'translateX(125vw) rotate(32deg)', pass: 'translateX(-125vw) rotate(-32deg)', 'seen-like': 'translateY(-115vh) rotate(7deg)', 'seen-dislike': 'translateY(115vh) rotate(-7deg)' }; surface.style.transition = 'transform .43s cubic-bezier(.6,0,.9,.45), opacity .43s ease'; surface.style.transform = exits[gesture.action]; surface.style.opacity = '0'; setTimeout(() => advanceCalibration(gesture.action), 430) } else feedback(gesture.action)
  })
  surface.addEventListener('pointercancel', clearDrag)
}
render(); loadTMDBMovies(); if (supabase) { supabase.auth.getSession().then(({ data }) => { authUser = data.session?.user || null; authLoading = false; render() }); supabase.auth.onAuthStateChange((_event, session) => { authUser = session?.user || null; authLoading = false; render() }) } else { authLoading = false; render() }
