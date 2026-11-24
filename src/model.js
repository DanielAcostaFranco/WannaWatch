// Online logistic-regression taste model: learns P(user enjoys this movie) from swipes and ratings.
//
// Refinements over a plain logistic regression:
// - Graded, weighted signals: "loved it" and star ratings count more than a quick pass, and a
//   3-star rating trains toward 0.5 instead of a hard yes/no.
// - Per-feature AdaGrad step sizes: features seen rarely (a specific director, a decade) learn fast
//   from their first few examples; common ones (Drama) settle down instead of swinging.
// - Richer features: decade, runtime band, language, audience size, plus cast / director / country
//   once a movie's details are loaded. Genres are scaled by 1/sqrt(count) so multi-genre films
//   don't get extra votes.
export const MODEL_VERSION = 4
export const emptyModel = () => ({ version: MODEL_VERSION, weights: {}, g2: {}, bias: 0, samples: 0 })

export const decadeOf = year => {
  const y = Number(year)
  return y > 1900 ? `${Math.floor(y / 10) * 10}s` : ''
}

export function movieFeatures(movie, now = new Date()) {
  const year = Number(movie.year) || 2000
  const features = {
    rating: Math.min(1, (movie.voteAverage || 0) / 10),
    popularity: Math.min(1, Math.log1p(movie.popularity || 0) / 8),
    recency: Math.max(0, 1 - (now.getFullYear() - year) / 80),
  }
  const genres = movie.genres || []
  const genreScale = genres.length ? 1 / Math.sqrt(genres.length) : 0
  genres.forEach(genre => { features[`genre:${genre}`] = genreScale })
  const decade = decadeOf(movie.year)
  if (decade) features[`era:${decade}`] = 1
  if (movie.language) features[`lang:${movie.language}`] = 1
  const votes = movie.voteCount || 0
  features[votes >= 5000 ? 'audience:blockbuster' : votes >= 500 ? 'audience:known' : 'audience:niche'] = 1
  const details = movie.details
  const runtime = details?.runtime || movie.runtime || 0
  if (runtime) features[runtime < 95 ? 'length:short' : runtime > 140 ? 'length:long' : 'length:medium'] = 1
  if (details) {
    details.countries?.slice(0, 2).forEach(country => { features[`country:${country}`] = 1 })
    details.cast?.slice(0, 5).forEach((person, index) => { features[`person:${person.id}`] = index < 3 ? 1 : 0.6 })
    details.directors?.forEach(person => { features[`person:${person.id}`] = 1.2 })
  }
  return features
}

const sigmoid = value => 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, value))))
const clamp = value => Math.max(-3, Math.min(3, value))

export function predict(model, movie) {
  const features = movieFeatures(movie)
  let total = model.bias || 0
  for (const [key, value] of Object.entries(features)) total += value * (model.weights[key] || 0)
  return sigmoid(total)
}

// label: 0..1 target (1 = loved). weight: how much this example should count.
export function train(model, movie, label, weight = 1) {
  if (!movie || typeof label !== 'number' || Number.isNaN(label)) return model
  model.g2 ||= {}
  const target = Math.max(0, Math.min(1, label))
  const features = movieFeatures(movie)
  const error = (target - predict(model, movie)) * weight
  for (const [key, value] of Object.entries(features)) {
    const gradient = error * value
    model.g2[key] = (model.g2[key] || 0) + gradient * gradient
    const rate = 0.35 / Math.sqrt(1 + model.g2[key])
    // Tiny L2 decay keeps one-off signals from sticking forever.
    model.weights[key] = clamp((model.weights[key] || 0) * 0.999 + rate * gradient)
  }
  model.g2.__bias = (model.g2.__bias || 0) + error * error
  model.bias = clamp((model.bias || 0) + (0.1 / Math.sqrt(1 + model.g2.__bias)) * error)
  model.samples = (model.samples || 0) + 1
  return model
}

// How strongly each action teaches the model, and toward which target.
const ACTION_SIGNAL = {
  'seen-like': { label: 1, weight: 1.5 },
  want: { label: 1, weight: 1 },
  pass: { label: 0, weight: 0.4 },
  'seen-dislike': { label: 0, weight: 1.5 },
}
export const signalFor = action => ACTION_SIGNAL[action] || null
export const labelFor = action => ACTION_SIGNAL[action]?.label ?? null

// Stars: 5 → 1.0, 4 → 0.8, 3 → 0.5, 2 → 0.2, 1 → 0.0, weighted like "loved it".
export const ratingSignal = stars => ({ label: [0, 0, 0.2, 0.5, 0.8, 1][stars] ?? 0.5, weight: 1.5 })

// What the model has learned, ranked: strongest likes / dislikes per feature family.
export function learnedTraits(model, family, { limit = 3, min = 0.35 } = {}) {
  const prefix = `${family}:`
  const entries = Object.entries(model.weights || {}).filter(([key]) => key.startsWith(prefix))
  return {
    likes: entries.filter(([, w]) => w >= min).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([key, w]) => ({ value: key.slice(prefix.length), weight: w })),
    dislikes: entries.filter(([, w]) => w <= -min).sort((a, b) => a[1] - b[1]).slice(0, limit).map(([key, w]) => ({ value: key.slice(prefix.length), weight: w })),
  }
}
