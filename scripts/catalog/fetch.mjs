// Step 1: pick the catalog (every normal feature film with enough votes) and fetch each movie's taste signals from TMDB.
// Resumable: details are cached one JSON line per movie in .cache/details.jsonl.
//   node scripts/catalog/fetch.mjs
import fs from 'node:fs'
import path from 'node:path'
import { pool, tmdb } from './tmdb.mjs'

const cacheDir = path.join(import.meta.dirname, '.cache')
fs.mkdirSync(cacheDir, { recursive: true })
const idsFile = path.join(cacheDir, 'ids.json')
const detailsFile = path.join(cacheDir, 'details.jsonl')

const thisYear = new Date().getFullYear()
const today = new Date().toISOString().slice(0, 10)

// Every "normal" feature film: 60+ minutes, not a TV movie, released, and voted on by enough people that
// TMDB has real taste signals for it (MIN_VOTES). About 50,000 films. Shorts, TV movies and obscure
// entries with almost no votes are left out: there's nothing to learn about who'd like them.
const MIN_VOTES = 25
const MIN_RUNTIME = 60
const TV_MOVIE = 10770
const FIRST_YEAR = 1900

async function discoverYear(year) {
  const ids = []
  for (let page = 1; page <= 500; page++) {
    const data = await tmdb('/discover/movie', {
      include_adult: 'false', sort_by: 'vote_count.desc', 'primary_release_date.lte': today, primary_release_year: year,
      'vote_count.gte': MIN_VOTES, 'with_runtime.gte': MIN_RUNTIME, without_genres: String(TV_MOVIE), page,
    })
    if (!data?.results?.length) break
    for (const movie of data.results) if (!movie.adult) ids.push(movie.id)
    if (page >= data.total_pages) break
  }
  return ids
}

async function collectIds() {
  if (fs.existsSync(idsFile)) return JSON.parse(fs.readFileSync(idsFile, 'utf8'))
  const ids = new Set()
  const years = []
  for (let year = FIRST_YEAR; year <= thisYear; year++) years.push(year)
  await pool(years, 6, async year => { for (const id of await discoverYear(year)) ids.add(id) })
  const list = [...ids]
  fs.writeFileSync(idsFile, JSON.stringify(list))
  return list
}

const pick = data => {
  const usRelease = data.release_dates?.results?.find(r => r.iso_3166_1 === 'US')
  const certs = (usRelease?.release_dates || []).map(r => r.certification).filter(c => c && c !== 'NR')
  return {
    id: data.id,
    title: data.title,
    original: data.original_title !== data.title ? data.original_title : undefined,
    year: Number((data.release_date || '').slice(0, 4)) || null,
    date: data.release_date || '',
    runtime: data.runtime || 0,
    lang: data.original_language,
    countries: (data.production_countries || []).map(c => c.iso_3166_1),
    genres: (data.genres || []).map(g => g.id),
    keywords: (data.keywords?.keywords || []).map(k => k.id),
    keywordNames: (data.keywords?.keywords || []).map(k => k.name),
    directors: (data.credits?.crew || []).filter(c => c.job === 'Director').map(c => c.id),
    writers: (data.credits?.crew || []).filter(c => c.department === 'Writing').slice(0, 4).map(c => c.id),
    composer: (data.credits?.crew || []).filter(c => c.job === 'Original Music Composer').map(c => c.id),
    cast: (data.credits?.cast || []).slice(0, 8).map(c => c.id),
    collection: data.belongs_to_collection?.id || null,
    recommendations: (data.recommendations?.results || []).map(r => r.id),
    similar: (data.similar?.results || []).map(r => r.id),
    poster: data.poster_path || '',
    backdrop: data.backdrop_path || '',
    overview: data.overview || '',
    vote: data.vote_average || 0,
    votes: data.vote_count || 0,
    popularity: data.popularity || 0,
    cert: certs[0] || '',
  }
}

const ids = await collectIds()
const done = new Set()
if (fs.existsSync(detailsFile)) {
  for (const line of fs.readFileSync(detailsFile, 'utf8').split('\n')) {
    if (!line) continue
    try { done.add(JSON.parse(line).id) } catch {}
  }
}
const todo = ids.filter(id => !done.has(id))
console.log(`catalog: ${ids.length} movies, ${done.size} cached, ${todo.length} to fetch`)
const out = fs.createWriteStream(detailsFile, { flags: 'a' })
let count = 0
const started = Date.now()
await pool(todo, 12, async id => {
  const data = await tmdb(`/movie/${id}`, { append_to_response: 'keywords,credits,recommendations,similar,release_dates' }).catch(error => { console.warn(id, error.message); return null })
  if (data && !data.adult) out.write(JSON.stringify(pick(data)) + '\n')
  if (++count % 500 === 0) console.log(`${count}/${todo.length} in ${Math.round((Date.now() - started) / 1000)}s`)
})
out.end()
console.log('done')
