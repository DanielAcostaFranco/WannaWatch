import { GENRES, GENRE_IDS } from './constants.js'

export class TmdbError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

const cache = new Map()

async function get(path, params = {}) {
  const query = new URLSearchParams({ path, language: 'en-US', ...params })
  const url = `/api/tmdb?${query}`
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
  id: movie.id, title: movie.title, year: movie.year, releaseDate: movie.releaseDate, genres: movie.genres,
  overview: movie.overview, poster: movie.poster, backdrop: movie.backdrop, voteAverage: movie.voteAverage,
  voteCount: movie.voteCount, popularity: movie.popularity, language: movie.language,
  runtime: movie.details?.runtime || movie.runtime || 0,
})

const today = () => new Date().toISOString().slice(0, 10)

// Discovery "lanes" give a mix of crowd-pleasers, acclaimed films, recent releases and personal picks.
export function discoveryLanes(prefs) {
  const base = { include_adult: 'false', 'vote_count.gte': '80', 'primary_release_date.lte': today() }
  if (prefs.maxRating) Object.assign(base, { certification_country: 'US', 'certification.lte': prefs.maxRating })
  const lanes = [
    { id: 'popular', params: { ...base, sort_by: 'popularity.desc' } },
    { id: 'acclaimed', params: { ...base, sort_by: 'vote_average.desc', 'vote_count.gte': '1500' } },
    { id: 'recent', params: { ...base, sort_by: 'primary_release_date.desc', 'vote_count.gte': '150' } },
  ]
  const genreIds = (prefs.genres || []).map(name => GENRE_IDS[name]).filter(Boolean)
  if (genreIds.length) lanes.push({ id: 'genres', params: { ...base, sort_by: 'popularity.desc', with_genres: genreIds.join('|') } })
  const people = (prefs.people || []).filter(person => person.id).map(person => person.id)
  if (people.length) lanes.push({ id: 'people', params: { ...base, sort_by: 'popularity.desc', 'vote_count.gte': '30', with_people: people.join('|') } })
  if (prefs.countries?.length) lanes.push({ id: 'countries', params: { ...base, sort_by: 'popularity.desc', 'vote_count.gte': '40', with_origin_country: prefs.countries.join('|') } })
  return lanes
}

export async function discoverPage(lane, page) {
  const data = await get('/discover/movie', { ...lane.params, page: String(page) })
  return { movies: (data.results || []).filter(movie => !movie.adult && movie.poster_path).map(mapMovie), totalPages: data.total_pages || 1 }
}

export async function trending() {
  const data = await get('/trending/movie/week')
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
  }))
  // Drop add-on resellers ("Paramount+ Amazon Channel", "… Roku Premium Channel") when the service itself is listed.
  const dedupe = items => {
    const brand = item => item.provider_name.toLowerCase().replace(/\s+(premium plus|premium|standard with ads|basic with ads|with ads|ad-supported)$/, '')
    const unique = (items || []).filter((item, index, all) => all.findIndex(other => brand(other) === brand(item)) === index)
    const direct = unique.filter(item => !/ channel$/i.test(item.provider_name))
    return direct.length ? direct : unique
  }
  return { link: fallback, stream: list(dedupe([...(data?.flatrate || []), ...(data?.free || []), ...(data?.ads || [])])), rent: list(dedupe(data?.rent)), buy: list(dedupe(data?.buy)) }
}

function usCertification(releaseDates) {
  const us = (releaseDates?.results || []).find(item => item.iso_3166_1 === 'US')
  return us?.release_dates?.map(item => item.certification).find(Boolean) || ''
}

export async function movieDetails(movie, region) {
  const data = await get(`/movie/${movie.id}`, { append_to_response: 'videos,credits,reviews,watch/providers,release_dates' })
  const videos = data.videos?.results || []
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
      certification: usCertification(data.release_dates),
      review: review ? { author: review.author, text: review.content.replace(/\s+/g, ' ').trim(), rating: review.author_details?.rating || null } : null,
      providers: mapProviders(data, data['watch/providers']?.results?.[region]),
    },
  }
}

export async function movieById(id) {
  const data = await get(`/movie/${id}`)
  return mapMovie(data)
}

export const formatRuntime = minutes => !minutes ? '' : minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60 ? `${minutes % 60}m` : ''}`.trim()
