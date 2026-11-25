const allowedPaths = [
  /^\/discover\/movie$/,
  /^\/trending\/movie\/(?:day|week)$/,
  /^\/watch\/providers\/movie$/,
  /^\/search\/(?:movie|person)$/,
  /^\/movie\/\d+(?:\/(?:watch\/providers|videos|reviews|credits|recommendations|release_dates))?$/,
]

const allowedParams = new Set([
  'language', 'region', 'include_adult', 'sort_by', 'page', 'query', 'year',
  'vote_count.gte', 'vote_average.gte', 'with_genres', 'without_genres',
  'with_people', 'with_original_language',
  'certification_country', 'certification', 'certification.lte',
  'primary_release_date.lte', 'primary_release_date.gte', 'release_date.lte', 'release_date.gte', 'with_release_type', 'with_runtime.gte',
  'watch_region', 'with_watch_providers', 'with_watch_monetization_types', 'append_to_response', 'include_video_language',
])

const allowedAppends = new Set(['videos', 'credits', 'reviews', 'watch/providers', 'release_dates', 'recommendations'])

// Public, read-only, GET-only: allow the Expo app (and its web preview) to call it from another origin.
const CORS = { 'Access-Control-Allow-Origin': '*' }

const json = (response, status, body, headers = {}) => {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS, ...headers })
  response.end(JSON.stringify(body))
}

export function tmdbRequestUrl(rawUrl) {
  const incoming = new URL(rawUrl, 'http://localhost')
  const path = incoming.searchParams.get('path') || ''
  if (!allowedPaths.some(pattern => pattern.test(path))) return null

  const url = new URL(`https://api.themoviedb.org/3${path}`)
  for (const [key, value] of incoming.searchParams) {
    if (key === 'path' || !allowedParams.has(key)) continue
    if (value.length > 200) return null
    url.searchParams.set(key, value)
  }

  const page = Number(url.searchParams.get('page') || 1)
  if (!Number.isInteger(page) || page < 1 || page > 500) return null
  if ((url.searchParams.get('query') || '').length > 150) return null
  const append = url.searchParams.get('append_to_response')
  if (append && !append.split(',').every(item => allowedAppends.has(item))) return null
  return url
}

export default async function handler(request, response) {
  if (request.method !== 'GET') {
    response.writeHead(405, { Allow: 'GET' })
    return response.end()
  }
  const url = tmdbRequestUrl(request.url)
  if (!url) return json(response, 400, { error: 'Invalid TMDB request' })

  const token = process.env.TMDB_READ_ACCESS_TOKEN
  const apiKey = process.env.TMDB_API_KEY
  if (!token && !apiKey) return json(response, 503, { error: 'TMDB is not configured' })
  if (!token) url.searchParams.set('api_key', apiKey)

  try {
    const upstream = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}`, Accept: 'application/json' } : { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    })
    const body = await upstream.text()
    response.writeHead(upstream.status, {
      ...CORS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': upstream.ok ? 'public, s-maxage=600, stale-while-revalidate=3600' : 'no-store',
    })
    response.end(body)
  } catch {
    json(response, 502, { error: 'TMDB is temporarily unavailable' })
  }
}
