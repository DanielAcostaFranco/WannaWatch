// Server-side TMDB access for the catalog build (reads the token from .env.local; never shipped to clients).
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../..')
for (const file of ['.env.local', '.env']) {
  const full = path.join(root, file)
  if (!fs.existsSync(full)) continue
  for (const line of fs.readFileSync(full, 'utf8').split('\n')) {
    const match = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/)
    if (!match) continue
    const value = match[2].replace(/^['"]|['"]$/g, '')
    if (/TMDB_READ_ACCESS_TOKEN$/.test(match[1])) process.env.TMDB_READ_ACCESS_TOKEN ||= value
  }
}
const token = process.env.TMDB_READ_ACCESS_TOKEN
if (!token) throw new Error('TMDB_READ_ACCESS_TOKEN missing in .env.local')

// Simple rate limiter: TMDB allows ~50 requests/second; stay well under it.
const MAX_PER_SECOND = 35
let stamps = []
async function slot() {
  for (;;) {
    const now = Date.now()
    stamps = stamps.filter(t => now - t < 1000)
    if (stamps.length < MAX_PER_SECOND) { stamps.push(now); return }
    await new Promise(r => setTimeout(r, 1000 - (now - stamps[0]) + 5))
  }
}

export async function tmdb(pathname, params = {}, attempt = 0) {
  await slot()
  const url = new URL(`https://api.themoviedb.org/3${pathname}`)
  for (const [k, v] of Object.entries({ language: 'en-US', ...params })) url.searchParams.set(k, String(v))
  let response
  try {
    response = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } })
  } catch (error) {
    if (attempt < 4) { await new Promise(r => setTimeout(r, 1000 * 2 ** attempt)); return tmdb(pathname, params, attempt + 1) }
    throw error
  }
  if (response.status === 429 || response.status >= 500) {
    if (attempt < 5) { await new Promise(r => setTimeout(r, 1000 * 2 ** attempt)); return tmdb(pathname, params, attempt + 1) }
  }
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`TMDB ${response.status} ${pathname}`)
  return response.json()
}

// Runs tasks with limited concurrency.
export async function pool(items, size, worker) {
  let index = 0
  const runners = Array.from({ length: size }, async () => {
    while (index < items.length) { const i = index++; await worker(items[i], i) }
  })
  await Promise.all(runners)
}
