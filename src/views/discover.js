import { ACTIONS, CALIBRATION_TARGET } from '../constants.js'
import { html } from '../lib/html.js'
import { t } from '../i18n.js'
import { icon } from '../lib/icons.js'
import { availability, serviceName } from '../recommendations.js'
import { dueWatchCheck, nextDiscoverTip } from '../store.js'
import { emptyState, genreLine, metaLine, poster, posterUrl, reasonFor, spinner, tipPopover } from './common.js'

// The "ghost" panel that previews the action while a card is being dragged.
export const ghostContent = action => html`<strong>${icon(ACTIONS[action].icon)}</strong><span>${t(ACTIONS[action].label)}</span><small>${t(ACTIONS[action].detail)}</small>`

export function movieCard(movie, state, { top = false } = {}) {
  const reason = reasonFor(movie, state)
  const providers = movie.details?.providers?.stream || []
  const where = availability(movie, state.prefs)
  return html`
    <article class="card ${top ? 'top' : 'under'}" data-key="tmdb:${movie.id}" ${top ? html`tabindex="0" aria-label="${movie.title}. ${t('Swipe right for watchlist, left to pass, up if you loved it, down if it was not for you. Arrow keys also work.')}"` : html`aria-hidden="true"`}>
      <img class="card-poster" src="${posterUrl(movie, 'w780')}" alt="" draggable="false" decoding="async">
      <div class="card-shade"></div>
      <div class="card-top">
        ${movie.voteAverage ? html`<span class="pill">${icon('starFill')} ${movie.voteAverage.toFixed(1)}</span>` : ''}
        ${where.mine ? html`<span class="pill pill-service">${icon('play')} ${t('On {service}', { service: serviceName(where.mine.name) })}</span>` : where.free ? html`<span class="pill pill-service">${icon('play')} ${t('Free on {service}', { service: serviceName(where.free.name) })}</span>` : ''}
        ${reason ? html`<span class="pill pill-tint">${icon('sparkles')} ${reason}</span>` : ''}
      </div>
      <div class="card-info">
        <h2 class="card-title">${movie.title}</h2>
        <p class="card-meta">${metaLine(movie)}${movie.genres?.length ? html` · ${genreLine(movie)}` : ''}</p>
        ${movie.overview ? html`<p class="card-overview">${movie.overview}</p>` : ''}
        <div class="card-footer">
          ${providers.length
            ? html`<div class="card-providers"><span>${t('Stream on')}</span>${providers.slice(0, 4).map(p => p.logo ? html`<img src="${p.logo}" alt="${p.name}" title="${p.name}">` : html`<b>${p.name}</b>`)}</div>`
            : html`<span></span>`}
          ${top ? html`<button class="card-more" data-action="open-current" aria-label="${t('More about {title}', { title: movie.title })}">${icon('info')}</button>` : ''}
        </div>
      </div>
    </article>`
}

const tutorial = () => html`
  <div class="tutorial" data-action="dismiss-tutorial">
    <div class="tutorial-card">
      <div class="tutorial-compass">
        <span class="t-up">${icon('arrowUp')}<small>${t('Loved it')}</small></span>
        <span class="t-left">${icon('arrowLeft')}<small>${t('Pass')}</small></span>
        <span class="t-right">${icon('arrowRight')}<small>${t('Watchlist')}</small></span>
        <span class="t-down">${icon('arrowDown')}<small>${t('Not for me')}</small></span>
        <b class="t-hand"></b>
      </div>
      <h3>${t('Swipe in four directions')}</h3>
      <p>${t('Right to save, left to pass. Up or down if you’ve already seen it.')}</p>
      <button class="btn btn-filled">${t('Got It')}</button>
    </div>
  </div>`

export function deckArea(deck, state) {
  if (deck.status === 'error' && !deck.current) {
    return html`<div class="deck deck-empty">${emptyState({ glyph: 'cloud', title: 'Can’t reach the movie catalog', body: deck.error || 'Check your connection and try again.', action: html`<button class="btn btn-filled" data-action="retry-catalog">${t('Try Again')}</button>` })}</div>`
  }
  if (!deck.current) {
    return deck.status === 'loading'
      ? html`<div class="deck deck-empty">${spinner('Finding movies')}<p class="muted">${t('Finding movies for you…')}</p></div>`
      : html`<div class="deck deck-empty">${emptyState({ glyph: 'sparkles', title: 'You’re all caught up', body: 'You’ve seen everything in your current mix. Try broadening your taste in Profile, or search for something specific.', action: html`<button class="btn btn-filled" data-action="retry-catalog">${t('Find More')}</button>` })}</div>`
  }
  return html`
    <div class="deck">
      ${deck.next ? movieCard(deck.next, state) : ''}
      ${movieCard(deck.current, state, { top: true })}
      <div class="ghost" data-ghost aria-hidden="true"></div>
      ${state.tutorialSeen ? '' : tutorial()}
    </div>`
}

// "How was it?" for a movie the user left to watch a few hours ago.
export function watchCheckCard(check) {
  if (!check) return ''
  const { movie } = check
  return html`
    <aside class="watch-check" data-watch-check="${movie.id}" role="group" aria-label="${t('How was {title}?', { title: movie.title })}">
      ${poster(movie, 'w154', 'watch-check-poster')}
      <div class="watch-check-body">
        <strong>${t('How was {title}?', { title: movie.title })}</strong>
        <div class="stars small" role="radiogroup" aria-label="${t('Your rating')}">
          ${[1, 2, 3, 4, 5].map(n => html`<button class="star" data-action="watch-check" data-id="${movie.id}" data-answer="${n}" aria-label="${t(n > 1 ? '{n} stars' : '{n} star', { n })}">${icon('star')}</button>`)}
        </div>
        <button class="link-btn" data-action="watch-check" data-id="${movie.id}" data-answer="not-yet">${t('I didn’t watch it')}</button>
      </div>
      <button class="tip-close" data-action="watch-check" data-id="${movie.id}" data-answer="later" aria-label="${t('Ask me later')}">${icon('xmark')}</button>
    </aside>`
}

export function discoverScreen(ctx) {
  const { state, ui, deck } = ctx
  const check = dueWatchCheck(state) // one prompt at a time: tips wait while this shows
  return html`
    <div class="discover">
      <header class="discover-header">
        <h1 class="large-title">${t('Discover')}</h1>
        <div class="header-actions">
          <button class="icon-btn" data-action="undo" aria-label="${t('Undo last swipe')}" ${ui.undo.length ? '' : 'disabled'}>${icon('undo')}</button>
          <button class="tonight-btn" data-action="tonight" ${ui.tonightLoading ? 'disabled' : ''}>
            ${ui.tonightLoading ? html`<span class="spinner small"><span></span></span>` : icon('wand')}<span>${t('Tonight')}</span>
          </button>
        </div>
      </header>
      ${watchCheckCard(check)}
      <div class="deck-wrap" data-deck>
        ${deckArea(deck, state)}
        ${deck.current && !check && nextDiscoverTip(state) ? tipPopover(nextDiscoverTip(state)) : ''}
      </div>
    </div>`
}

export function calibrationScreen(ctx) {
  const { state, deck } = ctx
  const done = Math.min(state.calibrated, CALIBRATION_TARGET)
  return html`
    <div class="onboarding calibrate">
      <div class="onboard-bar">
        <button class="nav-back" data-action="onboard-back">${icon('chevronLeft')}<span>${t('Back')}</span></button>
        <button class="link-btn" data-action="finish-onboarding">${t('Skip')}</button>
      </div>
      <div class="calibrate-head">
        <p class="eyebrow">${t('Step 3 of 3 · {done} of {total}', { done, total: CALIBRATION_TARGET })}</p>
        <h1>${t('Rate a few movies')}</h1>
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${CALIBRATION_TARGET}" aria-valuenow="${done}"><span style="width:${(done / CALIBRATION_TARGET) * 100}%"></span></div>
      </div>
      <div class="deck-wrap" data-deck>${deckArea(deck, state)}</div>
    </div>`
}
