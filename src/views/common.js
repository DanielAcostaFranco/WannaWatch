import { html } from '../lib/html.js'
import { icon } from '../lib/icons.js'
import { formatRuntime, imageUrl } from '../tmdb.js'

export const posterUrl = (movie, size = 'w500') => imageUrl(movie?.poster, size)

export const metaLine = movie => [
  movie.year,
  formatRuntime(movie.details?.runtime || movie.runtime),
  movie.details?.certification,
].filter(Boolean).join(' · ')

export const genreLine = movie => (movie.genres || []).join(', ')

export function poster(movie, size = 'w342', className = 'thumb') {
  const url = posterUrl(movie, size)
  return url
    ? html`<img class="${className}" src="${url}" alt="" loading="lazy" decoding="async">`
    : html`<div class="${className} thumb-empty">${icon('film')}</div>`
}

export function largeTitle(title, { trailing = '', leading = '' } = {}) {
  return html`
    <header class="navbar" data-navbar>
      <div class="navbar-bar">
        <div class="navbar-side">${leading}</div>
        <div class="navbar-title">${title}</div>
        <div class="navbar-side trailing">${trailing}</div>
      </div>
    </header>
    <h1 class="large-title">${title}</h1>`
}

export function pushedTitle(title, backLabel, backAction) {
  return html`
    <header class="navbar pushed is-collapsed" data-navbar>
      <div class="navbar-bar">
        <div class="navbar-side"><button class="nav-back" data-action="${backAction}">${icon('chevronLeft')}<span>${backLabel}</span></button></div>
        <div class="navbar-title">${title}</div>
        <div class="navbar-side trailing"></div>
      </div>
    </header>`
}

export const stars = (value, action = 'rate', size = '') => html`
  <div class="stars ${size}" role="radiogroup" aria-label="Your rating">
    ${[1, 2, 3, 4, 5].map(n => html`<button class="star ${n <= (value || 0) ? 'on' : ''}" data-action="${action}" data-value="${n}" role="radio" aria-checked="${String(n === value)}" aria-label="${n} star${n > 1 ? 's' : ''}">${icon(n <= (value || 0) ? 'starFill' : 'star')}</button>`)}
  </div>`

export const staticStars = value => html`<span class="mini-stars" aria-label="${value} out of 5 stars">${[1, 2, 3, 4, 5].map(n => icon(n <= value ? 'starFill' : 'star', n <= value ? 'on' : ''))}</span>`

export const spinner = (label = 'Loading') => html`<div class="spinner" role="status" aria-label="${label}"><span></span></div>`

export const emptyState = ({ glyph, title, body, action = '' }) => html`
  <div class="empty-state">
    <div class="empty-glyph">${icon(glyph)}</div>
    <h2>${title}</h2>
    <p>${body}</p>
    ${action}
  </div>`

export function reasonFor(movie, state) {
  const details = movie.details
  const people = new Map((state.prefs.people || []).map(person => [person.id, person.name]))
  const person = details && [...(details.directors || []), ...(details.cast || []).slice(0, 10)].find(item => people.has(item.id))
  if (person) return `With ${person.name}`
  const chosen = (movie.genres || []).find(genre => state.prefs.genres.includes(genre))
  if (chosen) return `Because you like ${chosen}`
  const learned = (movie.genres || []).find(genre => (state.genreWeights[genre] || 0) >= 3)
  if (learned) return `More ${learned} for you`
  if (movie.voteAverage >= 8 && movie.voteCount >= 1000) return 'Critically acclaimed'
  if (movie.popularity >= 150) return 'Trending now'
  return ''
}
