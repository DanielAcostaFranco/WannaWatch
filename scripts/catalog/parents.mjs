// Parents guide (public/catalog/parents.json): which popular films still need levels, and a check of the file.
// Levels are written by Claude in a Claude Code session (no API key needed), in batches, most-voted first.
//   node scripts/catalog/parents.mjs                # coverage, and the next 100 films to rate
//   node scripts/catalog/parents.mjs --todo 300     # the next 300 (id, title, year, US rating) as TSV
//   node scripts/catalog/parents.mjs --check        # validate the file
//   node scripts/catalog/parents.mjs --add batch.txt  # merge lines of "id a b c d e" (levels 0-10) into the file
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../..')
const file = path.join(root, 'public/catalog/parents.json')
const catalogFile = fs.readdirSync(path.join(root, 'public/catalog')).filter(f => /^catalog-v\d+\.json$/.test(f)).sort().at(-1)
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'public/catalog', catalogFile), 'utf8'))
const guide = JSON.parse(fs.readFileSync(file, 'utf8'))

const movies = catalog.movies.map(m => ({ id: m[0], title: m[1], year: m[2], votes: m[6], cert: m[9] })).sort((a, b) => b.votes - a.votes)
const rated = new Set([...Object.keys(guide.films).map(Number), ...(guide.skipped || [])])

const addArg = process.argv.indexOf('--add')
if (addArg > -1) {
  const lines = fs.readFileSync(process.argv[addArg + 1], 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'))
  let added = 0
  for (const line of lines) {
    // "id -": a film Claude doesn't know well enough to rate (e.g. too recent); it's left out of the to-do list.
    if (/^\d+\s+-$/.test(line)) { guide.skipped = [...new Set([...(guide.skipped || []), Number(line.split(/\s+/)[0])])]; continue }
    const [id, ...levels] = line.split(/[\s,:]+/).map(Number)
    if (!Number.isInteger(id) || levels.length !== guide.categories.length || levels.some(n => !Number.isInteger(n) || n < 0 || n > 10)) { console.warn('skipped:', line); continue }
    if (!guide.films[id]) added++
    guide.films[id] = levels
  }
  const json = JSON.stringify(guide, null, 2).replace(/\[\s+([\d,\s]+?)\s+\]/g, (_, inner) => `[${inner.split(',').map(x => x.trim()).join(', ')}]`)
  fs.writeFileSync(file, json + '\n')
  console.log(`added ${added}, now ${Object.keys(guide.films).length} films`)
  process.exit(0)
}

if (process.argv.includes('--check')) {
  const problems = []
  for (const [id, levels] of Object.entries(guide.films)) {
    if (!Array.isArray(levels) || levels.length !== guide.categories.length || levels.some(n => !Number.isInteger(n) || n < 0 || n > 10)) problems.push(`${id}: ${JSON.stringify(levels)}`)
  }
  console.log(problems.length ? `Problems:\n${problems.join('\n')}` : `OK: ${Object.keys(guide.films).length} films, all levels 0-10 (${(guide.skipped || []).length} skipped)`)
  process.exit(problems.length ? 1 : 0)
}

const todoArg = process.argv.indexOf('--todo')
const count = todoArg > -1 ? Number(process.argv[todoArg + 1]) || 100 : 100
const todo = movies.filter(m => !rated.has(m.id)).slice(0, count)
const covered = n => movies.slice(0, n).filter(m => rated.has(m.id)).length
if (todoArg === -1) console.log(`${rated.size} films rated · top 1,000: ${covered(1000)} · top 5,000: ${covered(5000)} (${catalogFile})`)
for (const m of todo) console.log(`${m.id}\t${m.title}\t${m.year}\t${m.cert || '-'}`)
