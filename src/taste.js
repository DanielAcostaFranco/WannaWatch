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

// Deck variety. Liking a few films of one kind pulls the profile hard toward it, and ranking by similarity
// alone then fills the deck with near-copies (20 superhero films in a row). Three guards:
// - crowding: a candidate loses score the more of the recent cards (`window`) it resembles, not just the
//   single closest one, so a kind that already filled the last cards has to wait its turn;
// - discovery slots: every `discoverEvery`-th card comes from another part of the person's taste. It starts
//   from one of the films they liked (`anchors`) that's unlike the recent cards, and picks the candidate
//   closest to it that's also unlike the recent cards — "more like Parasite" between the superhero films;
// - with no such liked film yet, the discovery card is simply the best film unlike the recent ones.
export const DECK_VARIETY = { diversity: 0.25, crowding: 1, window: 20, discoverEvery: 4, distinct: 0.45, pool: 400 }

// Ranks candidates: items = [{ id, vector, x, bonus? }]. Returns the top `count` in show order.
// explore=false uses the profile as-is (for evaluation and "best match" lists). diversity=0 skips variety.
// anchors: unit vectors of films the person liked, for discovery slots.
export function rank(taste, items, { count = 20, explore = true, diversity = DECK_VARIETY.diversity, variety = DECK_VARIETY, anchors = [], random = Math.random, recent = [], params = TASTE_PARAMS } = {}) {
  const direction = explore ? sampleProfile(taste, random, params) : unitProfile(taste)
  const scored = items.map(item => ({ item, score: scoreWith(direction, taste, item.x, params) + (item.bonus || 0) }))
  scored.sort((a, b) => b.score - a.score)
  if (!diversity) return scored.slice(0, count).map(s => s.item)
  const { crowding = 0, window = 8, discoverEvery = 0, distinct = 0.45, pool: poolSize = 60 } = variety || {}
  // Maximal marginal relevance over a shortlist: trade some score for variety.
  const pool = scored.slice(0, Math.max(count * 6, poolSize))
  const picked = []
  const shown = recent.slice(-window)
  const taken = new Set()
  // How much a vector resembles the recent cards: the closest one, and how crowded its neighborhood is.
  const resemblance = vector => {
    let closest = 0, crowd = 0
    for (const v of shown) {
      const s = dot(vector, v)
      if (s > closest) closest = s
      if (s > distinct) crowd += s
    }
    return { closest, crowd: shown.length ? crowd / shown.length : 0 }
  }
  const usedAnchors = new Set()
  const discoverPick = () => {
    // Liked films from parts of their taste the recent cards haven't covered; pick one at random.
    const fresh = anchors.map((v, i) => ({ v, i })).filter(a => !usedAnchors.has(a.i) && resemblance(a.v).closest < distinct)
    if (fresh.length) {
      const anchor = fresh[Math.floor(random() * fresh.length)]
      usedAnchors.add(anchor.i)
      let best = null, bestValue = -Infinity
      // Among the better half of the catalog for this person: close to the anchor, unlike the recent cards.
      for (const entry of scored.slice(0, Math.max(2000, Math.floor(scored.length / 2)))) {
        if (taken.has(entry.item.id)) continue
        const near = dot(entry.item.vector, anchor.v)
        if (near < distinct || resemblance(entry.item.vector).closest >= distinct) continue
        const value = near + 0.5 * entry.score
        if (value > bestValue) { bestValue = value; best = entry }
      }
      if (best) return best
    }
    for (const entry of scored) {
      if (!taken.has(entry.item.id) && resemblance(entry.item.vector).closest < distinct) return entry
    }
    return null
  }
  while (picked.length < count) {
    const discover = discoverEvery && shown.length >= discoverEvery && picked.length % discoverEvery === discoverEvery - 1
    let choice = discover ? discoverPick() : null
    if (!choice) {
      let bestValue = -Infinity
      for (const entry of pool) {
        if (taken.has(entry.item.id)) continue
        const { closest, crowd } = resemblance(entry.item.vector)
        const value = entry.score - diversity * closest - crowding * crowd
        if (value > bestValue) { bestValue = value; choice = entry }
      }
    }
    if (!choice) break
    taken.add(choice.item.id)
    picked.push(choice.item)
    shown.push(choice.item.vector)
    if (shown.length > window) shown.shift()
  }
  return picked
}

// How much the model knows (0 = nothing yet, 1 = plenty). For UI copy only.
export const confidence = taste => Math.min(1, taste.positives / 20)
