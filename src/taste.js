// Personal taste model on top of movie vectors.
//
// Taste profile: a vector in the same space as the movies — the weighted sum of the movies a person liked,
// minus (more gently) the ones they didn't. This "user = blend of the items they engaged with" profile is
// the approach behind large production recommenders, and it is robust with only a handful of signals.
//
// Score for a movie = similarity(profile, movie) + a popularity / quality nudge. The popularity nudge is
// strong while we know little about someone and fades as their profile fills in.
//
// Exploration: Thompson-style. Each ranking pass perturbs the profile with noise that shrinks as the person
// gives more feedback, so new users see a wider range and regulars see more precise picks.
// Variety: a maximal-marginal-relevance pass keeps the deck from being ten near-identical films.
//
// Settings were chosen with scripts/catalog/evaluate.mjs on real people's ratings (MovieLens), checking both
// overall accuracy and accuracy on movies beyond the blockbusters (so popularity can't fake good results).

export const TASTE_VERSION = 2
export const TASTE_PARAMS = { negative: 0.5, popularity: 0.05, coldPopularity: 0.6, coldHalfLife: 5, quality: 0.03, explore: 0.5 }

export const emptyTaste = k => ({ version: TASTE_VERSION, k, u: new Array(k).fill(0), n: 0, positives: 0 })

// Feature vector: the movie's unit taste vector, then its rating (vs 6.5) and audience size (log10 votes).
export function features(vector, movie) {
  const k = vector.length
  const x = new Float64Array(k + 2)
  for (let i = 0; i < k; i++) x[i] = vector[i]
  x[k] = (movie?.vote ?? movie?.voteAverage ?? 6.5) - 6.5
  x[k + 1] = Math.log10((movie?.votes ?? movie?.voteCount ?? 100) + 1)
  return x
}

// What each kind of feedback means: y = +1 liked / -1 didn't, c = how strongly it counts.
export const SIGNALS = {
  'seen-like': { y: 1, c: 1.6 },
  want: { y: 1, c: 1 },
  pass: { y: -1, c: 0.3 },
  'seen-dislike': { y: -1, c: 1.6 },
}
export function ratingSignal(stars) {
  if (stars >= 5) return { y: 1, c: 2 }
  if (stars >= 4) return { y: 1, c: 1.3 }
  if (stars >= 3) return { y: -1, c: 0.25 } // "fine" is a mild no: we want movies you'll love
  if (stars >= 2) return { y: -1, c: 1.2 }
  return { y: -1, c: 1.8 }
}

export function observe(taste, x, { y, c = 1 }, params = TASTE_PARAMS) {
  if (!c) return taste
  const w = y > 0 ? c : -params.negative * c
  for (let i = 0; i < taste.k; i++) taste.u[i] += w * x[i]
  taste.n += 1
  if (y > 0) taste.positives += 1
  return taste
}

const norm = v => Math.sqrt(v.reduce((s, x) => s + x * x, 0))
const popularityWeight = (taste, params) => params.popularity + params.coldPopularity / (1 + taste.n / params.coldHalfLife)

// Score with a given (unit) profile direction.
function scoreWith(direction, taste, x, params) {
  let sim = 0
  for (let i = 0; i < taste.k; i++) sim += direction[i] * x[i]
  return sim + popularityWeight(taste, params) * x[taste.k + 1] + params.quality * x[taste.k]
}

const unitProfile = taste => { const n = norm(taste.u); return n ? taste.u.map(v => v / n) : taste.u }
export const meanScore = (taste, x, params = TASTE_PARAMS) => scoreWith(unitProfile(taste), taste, x, params)

// Thompson-style draw: the profile plus noise that shrinks with feedback.
export function sampleProfile(taste, random = Math.random, params = TASTE_PARAMS) {
  const base = unitProfile(taste)
  const sigma = params.explore / Math.sqrt(1 + taste.positives) / Math.sqrt(taste.k)
  const drawn = base.map(v => v + sigma * gaussian(random))
  const n = norm(drawn)
  return n ? drawn.map(v => v / n) : drawn
}
function gaussian(random) {
  const u = Math.max(random(), 1e-12)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random())
}

const dot = (a, b) => { let s = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) s += a[i] * b[i]; return s }

// Ranks candidates: items = [{ id, vector, x, bonus? }]. Returns the top `count` in show order.
// explore=false uses the profile as-is (for evaluation and "best match" lists).
export function rank(taste, items, { count = 20, explore = true, diversity = 0.25, random = Math.random, recent = [], params = TASTE_PARAMS } = {}) {
  const direction = explore ? sampleProfile(taste, random, params) : unitProfile(taste)
  const scored = items.map(item => ({ item, score: scoreWith(direction, taste, item.x, params) + (item.bonus || 0) }))
  scored.sort((a, b) => b.score - a.score)
  if (!diversity) return scored.slice(0, count).map(s => s.item)
  // Maximal marginal relevance over a shortlist: trade a little score for variety.
  const pool = scored.slice(0, Math.max(count * 6, 60))
  const picked = []
  const shown = [...recent]
  while (picked.length < count && pool.length) {
    let best = 0, bestValue = -Infinity
    for (let i = 0; i < pool.length; i++) {
      let similarity = 0
      for (const v of shown) similarity = Math.max(similarity, dot(pool[i].item.vector, v))
      const value = pool[i].score - diversity * similarity
      if (value > bestValue) { bestValue = value; best = i }
    }
    const [choice] = pool.splice(best, 1)
    picked.push(choice.item)
    shown.push(choice.item.vector)
    if (shown.length > 8) shown.shift()
  }
  return picked
}

// How much the model knows (0 = nothing yet, 1 = plenty). For UI copy only.
export const confidence = taste => Math.min(1, taste.positives / 20)
