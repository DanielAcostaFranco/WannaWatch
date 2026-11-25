import { GENRES, LIMITS } from '../constants.js'
import { html } from '../lib/html.js'
import { t } from '../i18n.js'
import { icon } from '../lib/icons.js'
import { calibrationScreen } from './discover.js'
import { peopleEditor } from './profile.js'
import { catalogReady, onboardingChoices } from '../catalog.js'
import { posterUrl, spinner } from './common.js'

function welcome(ctx) {
  return html`
    <div class="onboarding welcome">
      <div class="welcome-art">
        <img class="welcome-mark" src="/assets/wannawatch-mark.png" alt="">
      </div>
      <div class="welcome-copy">
        <h1>${t('Welcome to')}<br>WannaWatch</h1>
        <ul class="feature-list">
          <li><span class="feature-icon tone-red">${icon('sparkles')}</span><div><strong>${t('Picks that learn')}</strong><p>${t('Every swipe teaches WannaWatch what you love.')}</p></div></li>
          <li><span class="feature-icon tone-blue">${icon('tv')}</span><div><strong>${t('Where to watch')}</strong><p>${t('See which of your services is streaming it.')}</p></div></li>
          <li><span class="feature-icon tone-orange">${icon('wand')}</span><div><strong>${t('Movie for tonight')}</strong><p>${t('One tap when you can’t decide.')}</p></div></li>
        </ul>
      </div>
      <div class="onboard-footer">
        <button class="btn btn-large btn-filled" data-action="onboard-next" data-step="favorites">${t('Get Started')}</button>
        ${ctx.supabaseEnabled && !ctx.user ? html`<button class="link-btn" data-action="open-signin">${t('I already have an account')}</button>` : ''}
      </div>
    </div>`
}

function genres(ctx) {
  const selected = ctx.state.prefs.genres
  return html`
    <div class="onboarding">
      <div class="onboard-bar">
        <button class="nav-back" data-action="onboard-next" data-step="welcome">${icon('chevronLeft')}<span>${t('Back')}</span></button>
        <button class="link-btn" data-action="onboard-next" data-step="people">${t('Skip')}</button>
      </div>
      <div class="onboard-head">
        <p class="eyebrow">${t('Step 1 of 3')}</p>
        <h1>${t('What do you love to watch?')}</h1>
        <p class="muted">${t('Pick up to {n} genres.', { n: LIMITS.genres })}</p>
      </div>
      <div class="chip-grid">
        ${Object.values(GENRES).sort((a, b) => t(a).localeCompare(t(b))).map(genre => html`<button class="chip ${selected.includes(genre) ? 'on' : ''}" data-action="pref-genre" data-value="${genre}" aria-pressed="${String(selected.includes(genre))}">${selected.includes(genre) ? icon('check') : ''}${t(genre)}</button>`)}
      </div>
      <div class="onboard-footer">
        <button class="btn btn-large btn-filled" data-action="onboard-next" data-step="people">${selected.length ? t('Continue with {n}', { n: selected.length }) : t('Continue')}</button>
      </div>
    </div>`
}

function people(ctx) {
  return html`
    <div class="onboarding">
      <div class="onboard-bar">
        <button class="nav-back" data-action="onboard-next" data-step="favorites">${icon('chevronLeft')}<span>${t('Back')}</span></button>
        <button class="link-btn" data-action="onboard-next" data-step="calibrate">${t('Skip')}</button>
      </div>
      <div class="onboard-head">
        <p class="eyebrow">${t('Step 2 of 3 · Optional')}</p>
        <h1>${t('Any favorite actors or directors?')}</h1>
        <p class="muted">${t('We’ll mix in more of their films.')}</p>
      </div>
      <div class="onboard-people">${peopleEditor(ctx)}</div>
      <div class="onboard-footer">
        <button class="btn btn-large btn-filled" data-action="onboard-next" data-step="calibrate">${t('Continue')}</button>
      </div>
    </div>`
}

// Step 1: tap movies you love. The strongest possible start for the taste model, for any kind of taste.
let choices = null
function favorites(ctx) {
  const { state, ui } = ctx
  const loved = Object.values(state.library).filter(entry => entry.reaction === 'seen-like').map(entry => entry.movie)
  const lovedIds = new Set(loved.map(movie => movie.id))
  if (!choices && catalogReady()) choices = onboardingChoices(36)
  const searching = (ui.favorites?.query || '').trim().length >= 2
  const grid = searching ? ui.favorites.results || [] : [...loved.filter(movie => !(choices || []).some(c => c.id === movie.id)), ...(choices || [])]
  const need = Math.max(0, 3 - loved.length)
  return html`
    <div class="onboarding favorites-step">
      <div class="onboard-bar">
        <button class="nav-back" data-action="onboard-next" data-step="welcome">${icon('chevronLeft')}<span>${t('Back')}</span></button>
      </div>
      <div class="onboard-head">
        <p class="eyebrow">${t('Step 1 of 3')}</p>
        <h1>${t('Pick movies you love')}</h1>
        <p class="muted">${t('Choose at least 3. The more you pick, the better your first recommendations.')}</p>
      </div>
      <div class="search-field-wrap">
        <label class="search-field">${icon('search')}<input type="search" data-fav-search placeholder="${t('Search for a movie you love')}" value="${ui.favorites?.query || ''}" autocomplete="off" aria-label="${t('Search for a movie you love')}"></label>
      </div>
      ${!catalogReady() && !searching ? html`<div class="center pad">${spinner('Loading')}</div>` : ''}
      ${searching && !ui.favorites.results ? html`<div class="center pad">${spinner('Searching')}</div>` : ''}
      <div class="love-grid" data-love-grid>
        ${grid.map(movie => html`
          <button class="love-tile ${lovedIds.has(movie.id) ? 'on' : ''}" data-action="love-toggle" data-id="${movie.id}" aria-pressed="${String(lovedIds.has(movie.id))}" aria-label="${movie.title}">
            <span class="love-poster">${movie.poster ? html`<img src="${posterUrl(movie, 'w342')}" alt="" loading="lazy">` : ''}${lovedIds.has(movie.id) ? html`<b class="love-heart">${icon('heartFill')}</b>` : ''}</span>
            <span class="love-title">${movie.title}</span>
          </button>`)}
      </div>
      <div class="onboard-footer">
        <button class="btn btn-large btn-filled" data-action="onboard-next" data-step="people" ${need ? 'disabled' : ''}>${need ? t('Pick {n} more', { n: need }) : t('Continue with {n}', { n: loved.length })}</button>
      </div>
    </div>`
}

export function onboardingScreen(ctx) {
  const step = ctx.state.onboardingStep
  if (step === 'favorites' || (step === 'genres' && catalogReady())) return favorites(ctx)
  if (step === 'genres') return genres(ctx)
  if (step === 'people') return people(ctx)
  if (step === 'calibrate') return calibrationScreen(ctx)
  return welcome(ctx)
}
