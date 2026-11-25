import { GENRES, GENRE_IDS } from './constants.js'
import { getLanguage, tmdbLocale } from './i18n.js'

export class TmdbError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

const cache = new Map()

// Origin of the /api/tmdb proxy. Empty = same origin (web); the Expo app sets it to the dev server or deployment.
let apiBase = ''
export function setApiBase(base) { apiBase = (base || '').replace(/\/$/, ''); cache.clear() }

async function get(path, params = {}) {
  const query = new URLSearchParams({ path, language: tmdbLocale(), ...params })
  const url = `${apiBase}/api/tmdb?${query}`
  if (cache.has(url)) return cache.get(url)
  const request = fetch(url).then(async response => {
    if (!response.ok) {
      const body = await response.json().catch(() => ({}))
      throw new TmdbError(response.status, body.error || body.status_message || `TMDB request failed (${response.status})`)
    }
    return response.json()
  })
  cache.set(url, request)
  request.catch(() => cache.delete(url))
  return request
}

export const imageUrl = (path, size = 'w500') => path ? `https://image.tmdb.org/t/p/${size}${path}` : ''

export function mapMovie(raw) {
  const genreNames = raw.genres
    ? raw.genres.map(genre => GENRES[genre.id] || genre.name)
    : (raw.genre_ids || []).map(id => GENRES[id]).filter(Boolean)
  return {
    id: raw.id,
    title: raw.title || raw.name || 'Untitled',
    year: (raw.release_date || '').slice(0, 4),
    releaseDate: raw.release_date || '',
    genres: genreNames.slice(0, 3),
    allGenres: genreNames,
    overview: raw.overview || '',
    poster: raw.poster_path || '',
    backdrop: raw.backdrop_path || '',
    voteAverage: Number(raw.vote_average) || 0,
    voteCount: Number(raw.vote_count) || 0,
    popularity: Number(raw.popularity) || 0,
    adult: raw.adult === true,
    language: raw.original_language || '',
  }
}

// The subset of a movie worth persisting in localStorage / syncing.
export const snapshot = movie => movie && ({
  id: movie.id, title: movie.title, year: movie.year, releaseDate: movie.releaseDate, genres: movie.genres, allGenres: movie.allGenres,
  overview: movie.overview, poster: movie.poster, backdrop: movie.backdrop, voteAverage: movie.voteAverage,
  voteCount: movie.voteCount, popularity: movie.popularity, language: movie.language,
  runtime: movie.details?.runtime || movie.runtime || 0,
})

const today = () => new Date().toISOString().slice(0, 10)

// Discovery "lanes" give a mix of crowd-pleasers, acclaimed films, recent releases and personal picks.
const serviceIds = prefs => (prefs.services || []).map(service => service.id).filter(Boolean)

// TMDB filters shared by every query that feeds Discover / Trending.
export function filterParams(prefs = {}) {
  const params = {}
  // "Only show what I can watch": my subscriptions, or only free-with-ads films if that's all I picked.
  if (prefs.servicesOnly) {
    const ids = serviceIds(prefs)
    if (ids.length) Object.assign(params, { watch_region: prefs.region || 'US', with_watch_providers: ids.join('|') })
    else if (prefs.includeFree) Object.assign(params, { watch_region: prefs.region || 'US', with_watch_monetization_types: 'free|ads' })
  }
  if (prefs.maxRating) {
    params.certification_country = 'US'
    if (prefs.ratingMode === 'only') params.certification = prefs.maxRating
    else params['certification.lte'] = prefs.maxRating
  }
  const hidden = (prefs.excludedGenres || []).map(name => GENRE_IDS[name]).filter(Boolean)
  if (hidden.length) params.without_genres = hidden.join(',')
  const only = prefs.genreMode === 'only' ? (prefs.genres || []).map(name => GENRE_IDS[name]).filter(Boolean) : []
  if (only.length) params.with_genres = only.join('|')
  return params
}

// learned: { people: [ids], genres: [names] } the model has picked up beyond explicit choices.
export function discoveryLanes(prefs, learned = {}) {
  const base = { include_adult: 'false', 'vote_count.gte': '80', 'primary_release_date.lte': today(), ...filterParams(prefs) }
  const onlyMode = prefs.genreMode === 'only' && (prefs.genres || []).length > 0
  const lanes = [
    { id: 'popular', params: { ...base, sort_by: 'popularity.desc' } },
    { id: 'acclaimed', params: { ...base, sort_by: 'vote_average.desc', 'vote_count.gte': '1500' } },
    { id: 'recent', params: { ...base, sort_by: 'primary_release_date.desc', 'vote_count.gte': '150' } },
  ]
  const genreIds = (prefs.genres || []).map(name => GENRE_IDS[name]).filter(Boolean)
  if (genreIds.length && !onlyMode) lanes.push({ id: 'genres', params: { ...base, sort_by: 'popularity.desc', with_genres: genreIds.join('|') } })
  const people = (prefs.people || []).filter(person => person.id).map(person => person.id)
  if (people.length) lanes.push({ id: 'people', params: { ...base, sort_by: 'popularity.desc', 'vote_count.gte': '30', with_people: people.join('|') } })
  // Adaptive lanes: what the model learned on its own. The id includes the values so a change starts a fresh lane.
  const learnedPeople = (learned.people || []).filter(id => !people.includes(id)).slice(0, 5)
  if (learnedPeople.length) lanes.push({ id: `learned-people:${learnedPeople.join(',')}`, params: { ...base, sort_by: 'vote_average.desc', 'vote_count.gte': '200', with_people: learnedPeople.join('|') } })
  // My services: a lane of films included in my subscriptions, and one of free-with-ads films.
  const ids = serviceIds(prefs)
  if (ids.length && !prefs.servicesOnly) lanes.push({ id: 'my-services', params: { ...base, sort_by: 'popularity.desc', watch_region: prefs.region || 'US', with_watch_providers: ids.join('|') } })
  if (prefs.includeFree) {
    const { with_watch_providers: _skip, ...free } = base
    lanes.push({ id: 'free', params: { ...free, sort_by: 'vote_average.desc', 'vote_count.gte': '300', watch_region: prefs.region || 'US', with_watch_monetization_types: 'free|ads' } })
  }
  const learnedGenres = onlyMode ? [] : (learned.genres || []).filter(name => !(prefs.genres || []).includes(name)).map(name => GENRE_IDS[name]).filter(Boolean).slice(0, 3)
  if (learnedGenres.length) lanes.push({ id: `learned-genres:${learnedGenres.join(',')}`, params: { ...base, sort_by: 'vote_average.desc', 'vote_count.gte': '600', with_genres: learnedGenres.join('|') } })
  return lanes
}

export async function discoverPage(lane, page) {
  const data = await get('/discover/movie', { ...lane.params, page: String(page) })
  return { movies: (data.results || []).filter(movie => !movie.adult && movie.poster_path).map(mapMovie), totalPages: data.total_pages || 1 }
}

const RATING_ORDER = ['G', 'PG', 'PG-13', 'R', 'NC-17']

// True when a US certification passes the user's rating filter ('max' = up to it, 'only' = exactly it).
// Unrated films pass a 'max' filter unless strict; an 'only' filter always requires the exact rating.
export function ratingAllowed(certification, maxRating, { strict = false, mode = 'max' } = {}) {
  if (!maxRating) return true
  if (mode === 'only') return certification === maxRating
  const rank = RATING_ORDER.indexOf(certification)
  if (rank < 0) return !strict
  return rank <= RATING_ORDER.indexOf(maxRating)
}

export async function usCertification(id) {
  const data = await get(`/movie/${id}/release_dates`)
  return usCertificationFrom(data)
}

export async function trending(prefs = {}) {
  // TMDB's trending endpoint can't filter by rating, so use a "popular right now" discover query instead.
  const filters = filterParams(prefs)
  const data = Object.keys(filters).length
    ? await get('/discover/movie', {
      sort_by: 'popularity.desc', include_adult: 'false', 'vote_count.gte': '30',
      'primary_release_date.gte': new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10),
      'primary_release_date.lte': today(), ...filters,
    })
    : await get('/trending/movie/week')
  return (data.results || []).filter(movie => !movie.adult && movie.poster_path).map(mapMovie)
}

export async function searchMovies(query) {
  const data = await get('/search/movie', { query, include_adult: 'false' })
  return (data.results || []).filter(movie => !movie.adult).map(mapMovie)
    .sort((a, b) => Number(Boolean(b.poster)) - Number(Boolean(a.poster)) || b.popularity - a.popularity)
}

export async function searchPeople(query) {
  const data = await get('/search/person', { query, include_adult: 'false' })
  return (data.results || [])
    .filter(person => ['Acting', 'Directing', 'Writing'].includes(person.known_for_department))
    .slice(0, 10)
    .map(person => ({ id: person.id, name: person.name, role: person.known_for_department === 'Acting' ? 'Actor' : 'Director', photo: person.profile_path || '' }))
}

const providerSearchUrls = {
  netflix: q => `https://www.netflix.com/search?q=${q}`,
  'prime video': q => `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${q}`,
  amazon: q => `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${q}`,
  disney: q => `https://www.disneyplus.com/search?q=${q}`,
  hulu: q => `https://www.hulu.com/search?q=${q}`,
  max: q => `https://play.max.com/search?q=${q}`,
  hbo: q => `https://play.max.com/search?q=${q}`,
  apple: q => `https://tv.apple.com/search?term=${q}`,
  paramount: q => `https://www.paramountplus.com/search/?q=${q}`,
  peacock: q => `https://www.peacocktv.com/search?q=${q}`,
  tubi: q => `https://tubitv.com/search/${q}`,
  'pluto': q => `https://pluto.tv/search/details?query=${q}`,
  youtube: q => `https://www.youtube.com/results?search_query=${q}+full+movie`,
  mubi: q => `https://mubi.com/search/films?query=${q}`,
  criterion: q => `https://www.criterionchannel.com/search?q=${q}`,
  plex: q => `https://watch.plex.tv/search?q=${q}`,
}

export function providerUrl(name, title, fallback) {
  const lower = name.toLowerCase()
  const match = Object.keys(providerSearchUrls).find(key => lower.includes(key))
  return match ? providerSearchUrls[match](encodeURIComponent(title)) : fallback
}

function mapProviders(movie, data) {
  const fallback = data?.link || `https://www.themoviedb.org/movie/${movie.id}/watch`
  const list = items => (items || []).slice(0, 8).map(item => ({
    id: item.provider_id, name: item.provider_name, logo: imageUrl(item.logo_path, 'w92'), url: providerUrl(item.provider_name, movie.title, fallback),
    kind: item.kind || 'subscription',
  }))
  const tag = (items, kind) => (items || []).map(item => ({ ...item, kind }))
  // Drop add-on resellers ("Paramount+ Amazon Channel", "… Roku Premium Channel") when the service itself is listed.
  const dedupe = items => {
    const brand = item => item.provider_name.toLowerCase().replace(/\s+(premium plus|premium|standard with ads|basic with ads|with ads|ad-supported)$/, '')
    const unique = (items || []).filter((item, index, all) => all.findIndex(other => brand(other) === brand(item)) === index)
    const direct = unique.filter(item => !/ channel$/i.test(item.provider_name))
    return direct.length ? direct : unique
  }
  // kind: 'subscription' (included in a plan), 'free', or 'ads' (free with ads, e.g. Tubi, YouTube Free).
  const stream = dedupe([...tag(data?.flatrate, 'subscription'), ...tag(data?.free, 'free'), ...tag(data?.ads, 'ads')])
  return { link: fallback, stream: list(stream), rent: list(dedupe(data?.rent)), buy: list(dedupe(data?.buy)) }
}

// A movie can have several US releases with different ratings (theatrical PG-13, a TV cut rated PG,
// a festival screening marked NR). Use the strictest real rating so filters never let a film through
// on a softer edition. "NR" (not rated) counts as unknown, not as "below G" like TMDB treats it.
export function usCertificationFrom(releaseDates) {
  const us = (releaseDates?.results || []).find(item => item.iso_3166_1 === 'US')
  const certs = (us?.release_dates || []).map(item => (item.certification || '').trim()).filter(cert => RATING_ORDER.includes(cert))
  return certs.sort((a, b) => RATING_ORDER.indexOf(b) - RATING_ORDER.indexOf(a))[0] || ''
}

// TMDB's own certification filter matches any single release (and counts NR as lowest), so results are
// re-checked against the real rating. knownCert(movie) can return an already-loaded rating (or undefined).
/**
 * @param {any[]} movies
 * @param {{ maxRating?: string | null, ratingMode?: string }} [prefs]
 * @param {(movie: any) => (string | undefined)} [knownCert]
 */
export async function verifyRatings(movies, prefs = {}, knownCert = () => undefined) {
  if (!prefs.maxRating) return movies
  const certs = await Promise.all(movies.map(movie => {
    const known = knownCert(movie)
    return known !== undefined ? known : usCertification(movie.id).catch(() => '')
  }))
  return movies.filter((_, index) => ratingAllowed(certs[index], prefs.maxRating, { strict: true, mode: prefs.ratingMode }))
}

export async function movieDetails(movie, region) {
  const lang = getLanguage()
  const data = await get(`/movie/${movie.id}`, { append_to_response: 'videos,credits,reviews,watch/providers,release_dates', include_video_language: lang === 'en' ? 'en,null' : `${lang},en,null` })
  // A trailer in the user's language if there is one, otherwise the original.
  const videos = [...(data.videos?.results || [])].sort((a, b) => (b.iso_639_1 === lang) - (a.iso_639_1 === lang))
  const trailer = videos.find(video => video.site === 'YouTube' && video.type === 'Trailer' && video.official)
    || videos.find(video => video.site === 'YouTube' && video.type === 'Trailer')
    || videos.find(video => video.site === 'YouTube' && video.type === 'Teaser')
  const review = (data.reviews?.results || []).find(item => item.content?.trim())
  return {
    ...mapMovie(data),
    details: {
      region,
      runtime: data.runtime || 0,
      tagline: data.tagline || '',
      countries: (data.production_countries || []).map(country => country.iso_3166_1),
      cast: (data.credits?.cast || []).slice(0, 15).map(person => ({ id: person.id, name: person.name, character: person.character || '', photo: person.profile_path || '' })),
      directors: (data.credits?.crew || []).filter(person => person.job === 'Director').map(person => ({ id: person.id, name: person.name })),
      trailer: trailer?.key || '',
      certification: usCertificationFrom(data.release_dates),
      review: review ? { author: review.author, text: review.content.replace(/\s+/g, ' ').trim(), rating: review.author_details?.rating || null } : null,
      providers: mapProviders(data, data['watch/providers']?.results?.[region]),
    },
  }
}

// New films for the catalog between rebuilds: popular ones out in theaters lately, plus ones just released
// for streaming/rent in this region. Feature films only (60+ minutes, no TV movies), like the catalog.
const daysAgo = days => new Date(Date.now() - days * 864e5).toISOString().slice(0, 10)
export async function recentReleases(region = 'US', { pages = 2 } = {}) {
  const base = { include_adult: 'false', sort_by: 'popularity.desc', 'with_runtime.gte': '60', without_genres: '10770', 'vote_count.gte': '5' }
  const queries = [
    { ...base, 'primary_release_date.gte': daysAgo(90), 'primary_release_date.lte': today() },
    { ...base, region, 'release_date.gte': daysAgo(60), 'release_date.lte': today(), with_release_type: '4|5' },
  ]
  const lists = await Promise.all(queries.flatMap(params => Array.from({ length: pages }, (_, i) =>
    get('/discover/movie', { ...params, page: String(i + 1) }).then(data => data.results || []).catch(() => []))))
  const seen = new Set()
  return lists.flat().filter(raw => !raw.adult && raw.poster_path && !seen.has(raw.id) && seen.add(raw.id)).map(mapMovie)
}

// What the catalog needs to place a new film: its runtime, US rating, and TMDB's "people also liked" list.
export async function releaseSignals(id) {
  const data = await get(`/movie/${id}`, { append_to_response: 'recommendations,release_dates' })
  return {
    movie: { ...mapMovie(data), runtime: data.runtime || 0 },
    cert: usCertificationFrom(data.release_dates) || '',
    tvMovie: (data.genres || []).some(genre => genre.id === 10770),
    neighbors: (data.recommendations?.results || []).map(item => item.id),
  }
}

export async function movieById(id) {
  const data = await get(`/movie/${id}`)
  return mapMovie(data)
}

export const formatRuntime = minutes => !minutes ? '' : minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60 ? `${minutes % 60}m` : ''}`.trim()

// Streaming services available in a region, most popular first (for the "My Services" picker).
export async function watchProviders(region = 'US') {
  const data = await get('/watch/providers/movie', { watch_region: region })
  const rank = item => item.display_priorities?.[region] ?? item.display_priority ?? 999
  const seen = new Set()
  return (data.results || [])
    .filter(item => !/ (amazon |apple tv |roku premium )?channel$/i.test(item.provider_name))
    // Rent/buy stores and JustWatch's own listings aren't subscriptions; free-with-ads services are covered by the "Free movies" switch.
    .filter(item => !/store$|^amazon video$|^google play|^youtube$|^fandango at home$|^microsoft store|^justwatch|^vudu$/i.test(item.provider_name))
    .sort((a, b) => rank(a) - rank(b))
    .filter(item => (seen.has(item.provider_name) ? false : seen.add(item.provider_name)))
    .slice(0, 36)
    .map(item => ({ id: item.provider_id, name: item.provider_name, logo: imageUrl(item.logo_path, 'w92') }))
}

// Extra candidates for Tonight's mood chip (same filters as Discover).
export async function moodCandidates(prefs, genres, page = 1) {
  const ids = genres.map(name => GENRE_IDS[name]).filter(Boolean)
  const params = { include_adult: 'false', 'vote_count.gte': '300', 'primary_release_date.lte': today(), sort_by: 'vote_average.desc', ...filterParams(prefs) }
  if (ids.length && !params.with_genres) params.with_genres = ids.join('|')
  const data = await get('/discover/movie', { ...params, page: String(page) })
  return (data.results || []).filter(movie => !movie.adult && movie.poster_path).map(mapMovie)
}
