// Online logistic-regression taste model. Learns P(user wants this movie) from swipes and ratings.
export const emptyModel = () => ({ version: 3, weights: {}, bias: 0, samples: 0 })

export function movieFeatures(movie, now = new Date()) {
  const year = Number(movie.year) || 2000
  const features = {
    rating: Math.min(1, (movie.voteAverage || 0) / 10),
    popularity: Math.min(1, Math.log1p(movie.popularity || 0) / 8),
    recency: Math.max(0, 1 - (now.getFullYear() - year) / 80),
  }
  ;(movie.genres || []).forEach(genre => { features[`genre:${genre}`] = 1 })
  if (movie.language) features[`lang:${movie.language}`] = 1
  const details = movie.details
  if (details) {
    details.countries?.forEach(country => { features[`country:${country}`] = 1 })
    details.cast?.slice(0, 5).forEach(person => { features[`person:${person.id}`] = 1 })
    details.directors?.forEach(person => { features[`person:${person.id}`] = 1 })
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

export function train(model, movie, label) {
  if (!movie || (label !== 0 && label !== 1)) return model
  const features = movieFeatures(movie)
  const error = label - predict(model, movie)
  const rate = 0.12 / Math.sqrt(1 + (model.samples || 0) / 25)
  for (const [key, value] of Object.entries(features)) {
    model.weights[key] = clamp((model.weights[key] || 0) * (1 - rate * 0.003) + rate * error * value)
  }
  model.bias = clamp((model.bias || 0) + rate * error)
  model.samples = (model.samples || 0) + 1
  return model
}

export const labelFor = action => ({ want: 1, 'seen-like': 1, pass: 0, 'seen-dislike': 0 })[action] ?? null
