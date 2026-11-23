import { ACTIONS, CALIBRATION_TARGET } from '../constants.js'
import { html } from '../lib/html.js'
import { icon } from '../lib/icons.js'
import { emptyState, genreLine, metaLine, posterUrl, reasonFor, spinner } from './common.js'

const stamp = action => html`<div class="stamp stamp-${ACTIONS[action].tone}" data-stamp="${action}">${icon(ACTIONS[action].icon)}<span>${ACTIONS[action].label}</span></div>`

export function movieCard(movie, state, { top = false } = {}) {
  const reason = reasonFor(movie, state)
  const providers = movie.details?.providers?.stream || []
  return html`
    <article class="card ${top ? 'top' : 'under'}" data-key="tmdb:${movie.id}" ${top ? html`tabindex="0" aria-label="${movie.title}. Swipe or use the buttons below."` : html`aria-hidden="true"`}>
      <img class="card-poster" src="${posterUrl(movie, 'w780')}" alt="" draggable="false" decoding="async">
      <div class="card-shade"></div>
      <div class="card-top">
        ${movie.voteAverage ? html`<span class="pill">${icon('starFill')} ${movie.voteAverage.toFixed(1)}</span>` : ''}
        ${reason ? html`<span class="pill pill-tint">${icon('sparkles')} ${reason}</span>` : ''}
      </div>
      ${top ? html`${stamp('want')}${stamp('pass')}${stamp('seen-like')}${stamp('seen-dislike')}` : ''}
      <div class="card-info">
        <h2 class="card-title">${movie.title}</h2>
        <p class="card-meta">${metaLine(movie)}${movie.genres?.length ? html` · ${genreLine(movie)}` : ''}</p>
        ${movie.overview ? html`<p class="card-overview">${movie.overview}</p>` : ''}
        <div class="card-footer">
          ${providers.length
            ? html`<div class="card-providers"><span>Stream on</span>${providers.slice(0, 4).map(p => p.logo ? html`<img src="${p.logo}" alt="${p.name}" title="${p.name}">` : html`<b>${p.name}</b>`)}</div>`
            : html`<span></span>`}
          ${top ? html`<button class="card-more" data-action="open-current" aria-label="More about ${movie.title}">${icon('info')}</button>` : ''}
        </div>
      </div>
    </article>`
}

export function deckActions() {
  return html`
    <div class="deck-actions" role="group" aria-label="Decide on this movie">
      ${['pass', 'seen-dislike', 'seen-like', 'want'].map(action => html`
        <button class="deck-btn tone-${ACTIONS[action].tone} ${action === 'pass' || action === 'want' ? 'big' : ''}" data-action="swipe" data-swipe="${action}" aria-label="${ACTIONS[action].label}: ${ACTIONS[action].detail}">
          <span class="deck-btn-circle">${icon(ACTIONS[action].icon)}</span>
          <span class="deck-btn-label">${ACTIONS[action].label}</span>
        </button>`)}
    </div>`
}

const tutorial = () => html`
  <div class="tutorial" data-action="dismiss-tutorial">
    <div class="tutorial-card">
      <div class="tutorial-compass">
        <span class="t-up">${icon('arrowUp')}<small>Loved it</small></span>
        <span class="t-left">${icon('arrowLeft')}<small>Pass</small></span>
        <span class="t-right">${icon('arrowRight')}<small>Watchlist</small></span>
        <span class="t-down">${icon('arrowDown')}<small>Not for me</small></span>
        <b class="t-hand"></b>
      </div>
      <h3>Swipe in four directions</h3>
      <p>Right to save, left to pass. Up or down if you’ve already seen it. Or use the buttons.</p>
      <button class="btn btn-filled">Got It</button>
    </div>
  </div>`

export function deckArea(deck, state) {
  if (deck.status === 'error' && !deck.current) {
    return html`<div class="deck deck-empty">${emptyState({ glyph: 'cloud', title: 'Can’t reach the movie catalog', body: deck.error || 'Check your connection and try again.', action: html`<button class="btn btn-filled" data-action="retry-catalog">Try Again</button>` })}</div>`
  }
  if (!deck.current) {
    return deck.status === 'loading'
      ? html`<div class="deck deck-empty">${spinner('Finding movies')}<p class="muted">Finding movies for you…</p></div>`
      : html`<div class="deck deck-empty">${emptyState({ glyph: 'sparkles', title: 'You’re all caught up', body: 'You’ve seen everything in your current mix. Try broadening your taste in Profile, or search for something specific.', action: html`<button class="btn btn-filled" data-action="retry-catalog">Find More</button>` })}</div>`
  }
  return html`
    <div class="deck">
      ${deck.next ? movieCard(deck.next, state) : ''}
      ${movieCard(deck.current, state, { top: true })}
      ${state.tutorialSeen ? '' : tutorial()}
    </div>`
}

export function discoverScreen(ctx) {
  const { state, ui, deck } = ctx
  return html`
    <div class="discover">
      <header class="discover-header">
        <h1 class="large-title">Discover</h1>
        <div class="header-actions">
          <button class="icon-btn" data-action="undo" aria-label="Undo last swipe" ${ui.undo.length ? '' : 'disabled'}>${icon('undo')}</button>
          <button class="tonight-btn" data-action="tonight" ${ui.tonightLoading ? 'disabled' : ''}>
            ${ui.tonightLoading ? html`<span class="spinner small"><span></span></span>` : icon('wand')}<span>Tonight</span>
          </button>
        </div>
      </header>
      <div class="deck-wrap" data-deck>${deckArea(deck, state)}</div>
      ${deck.current ? deckActions() : ''}
    </div>`
}

export function calibrationScreen(ctx) {
  const { state, deck } = ctx
  const done = Math.min(state.calibrated, CALIBRATION_TARGET)
  return html`
    <div class="onboarding calibrate">
      <div class="onboard-bar">
        <button class="nav-back" data-action="onboard-back">${icon('chevronLeft')}<span>Back</span></button>
        <button class="link-btn" data-action="finish-onboarding">Skip</button>
      </div>
      <div class="calibrate-head">
        <p class="eyebrow">Step 3 of 3 · ${done} of ${CALIBRATION_TARGET}</p>
        <h1>Rate a few movies</h1>
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${CALIBRATION_TARGET}" aria-valuenow="${done}"><span style="width:${(done / CALIBRATION_TARGET) * 100}%"></span></div>
      </div>
      <div class="deck-wrap" data-deck>${deckArea(deck, state)}</div>
      ${deck.current ? deckActions() : ''}
    </div>`
}
