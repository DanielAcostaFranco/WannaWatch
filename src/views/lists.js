import { html } from '../lib/html.js'
import { icon } from '../lib/icons.js'
import { libraryEntry, seenEntries, tipVisible, watchlistEntries } from '../store.js'
import { TIPS } from '../constants.js'
import { emptyState, genreLine, largeTitle, poster, spinner, staticStars, tipCard } from './common.js'

function movieRow(movie, state, { trailing = '', badges = true } = {}) {
  const entry = libraryEntry(state, movie)
  const badge = !badges ? '' : entry?.status === 'watchlist' ? icon('bookmarkFill', 'row-badge want')
    : entry?.reaction === 'seen-like' ? icon('heartFill', 'row-badge like') : ''
  return html`
    <button class="row movie-row" data-action="open-movie" data-id="${movie.id}">
      ${poster(movie, 'w154')}
      <span class="row-text">
        <span class="row-title">${movie.title}</span>
        <span class="row-subtitle">${[movie.year, genreLine(movie)].filter(Boolean).join(' · ')}</span>
        ${trailing}
      </span>
      ${badge}
      <span class="row-accessory">${icon('chevronRight')}</span>
    </button>`
}

export function searchScreen() {
  // The shell renders once so the input keeps focus while results update below it.
  return html`
    ${largeTitle('Search')}
    <div class="search-field-wrap">
      <label class="search-field">
        ${icon('search')}
        <input type="search" data-search placeholder="Movies" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="Search movies">
        <button class="search-clear" data-action="clear-search" aria-label="Clear search" hidden>${icon('xmark')}</button>
      </label>
    </div>
    <div class="search-results" data-search-results></div>`
}

export function searchResults(ctx) {
  const { state, ui } = ctx
  if (ui.search.query.trim()) {
    if (ui.search.loading && !ui.search.results) return html`<div class="center pad">${spinner('Searching')}</div>`
    if (ui.search.error) return emptyState({ glyph: 'cloud', title: 'Search isn’t available', body: ui.search.error })
    const results = ui.search.results || []
    if (!results.length) return emptyState({ glyph: 'search', title: `No results for “${ui.search.query.trim()}”`, body: 'Check the spelling or try a different title.' })
    return html`<div class="list inset">${results.map(movie => movieRow(movie, state))}</div>`
  }
  if (ui.trending.error) return emptyState({ glyph: 'cloud', title: 'Can’t load trending movies', body: ui.trending.error })
  if (!ui.trending.items) return html`<div class="center pad">${spinner('Loading')}</div>`
  return html`
    ${tipVisible(state, TIPS.search.id) ? tipCard(TIPS.search) : ''}
    <h2 class="section-heading">Trending This Week</h2>
    <div class="poster-grid">
      ${ui.trending.items.slice(0, 18).map(movie => html`
        <button class="poster-tile" data-action="open-movie" data-id="${movie.id}" aria-label="${movie.title}">
          ${poster(movie, 'w342', 'tile-img')}
          <span>${movie.title}</span>
        </button>`)}
    </div>`
}

export function libraryScreen(ctx) {
  const { state, ui } = ctx
  const segment = ui.librarySegment
  const want = watchlistEntries(state)
  const seen = seenEntries(state)
  const entries = segment === 'watchlist' ? want : seen
  return html`
    ${largeTitle('Watchlist')}
    ${tipVisible(state, TIPS.library.id) ? tipCard(TIPS.library) : ''}
    <div class="segmented-wrap">
      <div class="segmented wide" role="tablist">
        <button role="tab" class="${segment === 'watchlist' ? 'on' : ''}" aria-selected="${String(segment === 'watchlist')}" data-action="segment" data-segment="watchlist">To Watch${want.length ? ` (${want.length})` : ''}</button>
        <button role="tab" class="${segment === 'seen' ? 'on' : ''}" aria-selected="${String(segment === 'seen')}" data-action="segment" data-segment="seen">Watched${seen.length ? ` (${seen.length})` : ''}</button>
      </div>
    </div>
    ${entries.length
      ? html`<div class="list inset">${entries.map(entry => movieRow(entry.movie, state, {
          badges: false,
          trailing: segment === 'seen' && entry.rating ? html`<span class="row-subtitle">${staticStars(entry.rating)}</span>` : '',
        }))}</div>
        <p class="list-footer">${segment === 'watchlist' ? 'Tap a movie to see where to stream it.' : 'Your ratings teach WannaWatch what you like.'}</p>`
      : segment === 'watchlist'
        ? emptyState({ glyph: 'bookmark', title: 'Nothing saved yet', body: 'Swipe right on a movie in Discover, or tap Watchlist on any movie, to save it here.', action: html`<button class="btn btn-filled" data-action="tab" data-tab="discover">Start Discovering</button>` })
        : emptyState({ glyph: 'heart', title: 'No watched movies yet', body: 'Swipe up or down on movies you’ve seen, or rate them, and they’ll show up here.' })}`
}
