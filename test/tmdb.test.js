import test from 'node:test'
import assert from 'node:assert/strict'
import handler, { tmdbRequestUrl } from '../api/tmdb.js'

function responseRecorder() {
  return {
    status: null,
    headers: null,
    body: null,
    writeHead(status, headers = {}) { this.status = status; this.headers = headers; return this },
    end(body = '') { this.body = body; return this },
  }
}

test('only app-used TMDB paths can be requested', () => {
  assert.equal(tmdbRequestUrl('/api/tmdb?path=/discover/movie&page=2')?.pathname, '/3/discover/movie')
  assert.equal(tmdbRequestUrl('/api/tmdb?path=/movie/42/watch/providers')?.pathname, '/3/movie/42/watch/providers')
  assert.equal(tmdbRequestUrl('/api/tmdb?path=https://evil.example') , null)
  assert.equal(tmdbRequestUrl('/api/tmdb?path=/movie/42/account_states'), null)
  assert.equal(tmdbRequestUrl('/api/tmdb?path=/discover/movie&page=999'), null)
  assert.equal(tmdbRequestUrl('/api/tmdb?path=/trending/movie/week')?.pathname, '/3/trending/movie/week')
  assert.equal(tmdbRequestUrl('/api/tmdb?path=/movie/42/release_dates')?.pathname, '/3/movie/42/release_dates')
})

test('only known filters and appended resources are forwarded', () => {
  const url = tmdbRequestUrl('/api/tmdb?path=/discover/movie&certification.lte=PG-13&certification_country=US&with_people=1|2&session_id=steal')
  assert.equal(url.searchParams.get('certification.lte'), 'PG-13')
  assert.equal(url.searchParams.get('with_people'), '1|2')
  assert.equal(url.searchParams.has('session_id'), false)
  assert.equal(tmdbRequestUrl('/api/tmdb?path=/movie/42&append_to_response=videos,credits,watch/providers')?.searchParams.get('append_to_response'), 'videos,credits,watch/providers')
  assert.equal(tmdbRequestUrl('/api/tmdb?path=/movie/42&append_to_response=account_states'), null)
})

test('proxy adds private bearer token server-side and does not forward client auth', async () => {
  const previousToken = process.env.TMDB_READ_ACCESS_TOKEN
  const previousFetch = globalThis.fetch
  process.env.TMDB_READ_ACCESS_TOKEN = 'test-server-token'
  let called
  globalThis.fetch = async (url, options) => {
    called = { url: String(url), options }
    return { ok: true, status: 200, text: async () => '{"results":[]}' }
  }
  try {
    const response = responseRecorder()
    await handler({ method: 'GET', url: '/api/tmdb?path=/search/movie&query=Arrival&api_key=attacker' }, response)
    assert.equal(response.status, 200)
    assert.equal(response.body, '{"results":[]}')
    assert.equal(called.options.headers.Authorization, 'Bearer test-server-token')
    assert.equal(called.url.includes('attacker'), false)
    assert.equal(called.url.includes('test-server-token'), false)
  } finally {
    globalThis.fetch = previousFetch
    if (previousToken === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN
    else process.env.TMDB_READ_ACCESS_TOKEN = previousToken
  }
})

test('proxy rejects methods other than GET without calling TMDB', async () => {
  const response = responseRecorder()
  await handler({ method: 'POST', url: '/api/tmdb?path=/discover/movie' }, response)
  assert.equal(response.status, 405)
  assert.equal(response.headers.Allow, 'GET')
})

test('proxy reports missing server credentials without exposing details', async () => {
  const previousToken = process.env.TMDB_READ_ACCESS_TOKEN
  const previousKey = process.env.TMDB_API_KEY
  delete process.env.TMDB_READ_ACCESS_TOKEN
  delete process.env.TMDB_API_KEY
  try {
    const response = responseRecorder()
    await handler({ method: 'GET', url: '/api/tmdb?path=/discover/movie' }, response)
    assert.equal(response.status, 503)
    assert.deepEqual(JSON.parse(response.body), { error: 'TMDB is not configured' })
  } finally {
    if (previousToken !== undefined) process.env.TMDB_READ_ACCESS_TOKEN = previousToken
    if (previousKey !== undefined) process.env.TMDB_API_KEY = previousKey
  }
})
