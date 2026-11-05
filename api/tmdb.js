const allowedPaths = [
  /^\/discover\/movie$/,
  /^\/search\/(movie|person)$/,
  /^\/movie\/\d+(?:\/(?:watch\/providers|videos|reviews|credits))?$/,
]

export function tmdbRequestUrl(rawUrl) {
  const incoming = new URL(rawUrl, 'http://localhost')
  const path = incoming.searchParams.get('path') || ''
  if (!allowedPaths.some(pattern => pattern.test(path))) return null

  const url = new URL(`https://api.themoviedb.org/3${path}`)
  for (const [key, value] of incoming.searchParams) {
    if (key !== 'path' && ['language', 'region', 'include_adult', 'sort_by', 'page', 'vote_count.gte', 'with_genres', 'query'].includes(key)) {
      url.searchParams.set(key, value)
    }
  }
  const page = Number(url.searchParams.get('page') || 1)
  if (!Number.isInteger(page) || page < 1 || page > 100 || (url.searchParams.get('query') || '').length > 150) return null
  return url
}

export default async function handler(request, response) {
  if (request.method !== 'GET') return response.writeHead(405, { Allow: 'GET' }).end()
  const url = tmdbRequestUrl(request.url)
  if (!url) return response.writeHead(400).end(JSON.stringify({ error: 'Invalid TMDB request' }))

  const token = process.env.TMDB_READ_ACCESS_TOKEN
  const apiKey = process.env.TMDB_API_KEY
  if (!token && !apiKey) return response.writeHead(503).end(JSON.stringify({ error: 'TMDB is not configured' }))
  if (!token) url.searchParams.set('api_key', apiKey)

  try {
    const upstream = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}`, Accept: 'application/json' } : { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    })
    const body = await upstream.text()
    response.writeHead(upstream.status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': upstream.ok ? 'public, s-maxage=300, stale-while-revalidate=600' : 'no-store',
    })
    response.end(body)
  } catch {
    response.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
    response.end(JSON.stringify({ error: 'TMDB is temporarily unavailable' }))
  }
}
