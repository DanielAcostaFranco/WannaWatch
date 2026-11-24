import { GENRES, LIMITS, MAX_RATINGS, REGIONS, TIPS } from '../constants.js'
import { html } from '../lib/html.js'
import { icon } from '../lib/icons.js'
import { genreState, seenEntries, tipVisible, watchlistEntries } from '../store.js'
import { ratingSummary, tasteSummary } from '../recommendations.js'
import { imageUrl } from '../tmdb.js'
import { largeTitle, pushedTitle, spinner, tipCard } from './common.js'

const summary = (items, empty = 'None') => items.length ? (items.length > 2 ? `${items.slice(0, 2).join(', ')} +${items.length - 2}` : items.join(', ')) : empty

const navRow = (iconName, tone, title, value, page) => html`
  <button class="row row-nav" data-action="profile-page" data-page="${page}">
    <span class="row-icon tone-${tone}">${icon(iconName)}</span>
    <span class="row-title">${title}</span>
    <span class="row-value">${value}</span>
    <span class="row-accessory">${icon('chevronRight')}</span>
  </button>`

function account(ctx) {
  if (!ctx.supabaseEnabled) return ''
  const user = ctx.user
  if (!user) {
    return html`
      <div class="list inset">
        <button class="row account-row" data-action="open-signin">
          <span class="avatar">${icon('person')}</span>
          <span class="row-text"><span class="row-title">Sign In</span><span class="row-subtitle">Sync your watchlist and taste across devices</span></span>
          <span class="row-accessory">${icon('chevronRight')}</span>
        </button>
      </div>`
  }
  const name = user.user_metadata?.full_name || user.user_metadata?.name || user.email || 'Signed in'
  return html`
    <div class="list inset">
      <div class="row account-row">
        <span class="avatar filled">${(name[0] || '?').toUpperCase()}</span>
        <span class="row-text"><span class="row-title">${name}</span><span class="row-subtitle">${ctx.ui.syncing ? 'Syncing…' : `Synced${user.email && user.email !== name ? ` · ${user.email}` : ''}`}</span></span>
      </div>
    </div>`
}

export function profileHome(ctx) {
  const { state, user } = ctx
  const prefs = state.prefs
  const hideR = prefs.ratingMode !== 'only' && ['G', 'PG', 'PG-13'].includes(prefs.maxRating)
  const ratingLabel = ratingSummary(prefs)
  const learned = tasteSummary(state)
  const favoriteLabel = prefs.genres.length ? `${prefs.genreMode === 'only' ? 'Only ' : ''}${summary(prefs.genres)}` : 'None'
  return html`
    ${largeTitle('Profile')}
    ${tipVisible(state, TIPS.profile.id) ? tipCard(TIPS.profile) : ''}
    ${account(ctx)}
    <div class="stat-grid">
      <button class="stat" data-action="tab" data-tab="library" data-segment="watchlist"><strong>${watchlistEntries(state).length}</strong><span>To Watch</span></button>
      <button class="stat" data-action="tab" data-tab="library" data-segment="seen"><strong>${seenEntries(state).length}</strong><span>Watched</span></button>
      <div class="stat"><strong>${state.decided.length}</strong><span>Swiped</span></div>
    </div>
    <div class="list-group">
      <div class="list-header">Your Taste</div>
      <div class="list inset">
        ${navRow('masks', 'purple', 'Favorite Genres', favoriteLabel, 'genres')}
        ${navRow('xmark', 'red', 'Hidden Genres', summary(prefs.excludedGenres), 'hidden-genres')}
        ${navRow('people', 'orange', 'Actors & Directors', summary(prefs.people.map(person => person.name)), 'people')}
      </div>
      <div class="list-footer">These steer what Discover shows you. Hidden genres never appear in Discover, Trending or Tonight.</div>
    </div>
    <div class="list-group">
      <div class="list-header">What WannaWatch Learned</div>
      <div class="list inset">
        <div class="row"><span class="row-title">You enjoy</span><span class="row-value wrap-value">${learned.likes.length ? learned.likes.join(', ') : 'Still learning…'}</span></div>
        <div class="row"><span class="row-title">Not your thing</span><span class="row-value wrap-value">${learned.dislikes.length ? learned.dislikes.join(', ') : '—'}</span></div>
      </div>
      <div class="list-footer">Learned from ${learned.signals} swipe${learned.signals === 1 ? '' : 's'} and ratings. Loving or rating a movie teaches more than passing on it.</div>
    </div>
    <div class="list-group">
      <div class="list-header">Discovery</div>
      <div class="list inset">
        ${navRow('play', 'blue', 'My Services', servicesSummary(prefs), 'services')}
        ${navRow('tv', 'green', 'Streaming Region', REGIONS[prefs.region] || prefs.region, 'region')}
        <div class="row row-nav">
          <span class="row-icon tone-red">${icon('shield')}</span>
          <span class="row-title">Hide R-Rated Movies</span>
          <span class="row-value"></span>
          <label class="switch"><input type="checkbox" data-hide-r ${hideR ? 'checked' : ''} aria-label="Hide R-rated and 18+ movies"><span></span></label>
        </div>
        ${navRow('shield', 'gray', 'Content Rating', ratingLabel, 'rating')}
      </div>
      <div class="list-footer">${hideR ? 'R, NC-17 and adult movies are hidden from Discover, Search and Tonight.' : 'Adult (18+) content is always hidden. Use Content Rating to show only certain ratings.'}</div>
    </div>
    <div class="list-group">
      <div class="list inset">
        <button class="row row-button" data-action="retrain">Reset Taste Profile</button>
        <button class="row row-button" data-action="reset-tips">Show Tips Again</button>
        <button class="row row-button destructive" data-action="erase">Erase All Data</button>
        ${user ? html`<button class="row row-button destructive" data-action="signout">Sign Out</button>` : ''}
      </div>
      <div class="list-footer">Resetting your taste keeps your watchlist and ratings. Erasing removes everything stored on this device.</div>
    </div>
    <p class="fine-print center attribution">Movie data and images from <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer">TMDB</a>. Streaming availability from JustWatch. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>`
}

function servicesSummary(prefs) {
  const names = prefs.services.map(service => service.name)
  if (prefs.includeFree) names.push('Free')
  return names.length ? `${prefs.servicesOnly ? 'Only ' : ''}${summary(names)}` : 'Not set'
}

const switchRow = (label, detail, on, action) => html`
  <div class="row">
    <span class="row-text"><span class="row-title">${label}</span>${detail ? html`<span class="row-subtitle wrap">${detail}</span>` : ''}</span>
    <label class="switch"><input type="checkbox" data-switch="${action}" ${on ? 'checked' : ''} aria-label="${label}"><span></span></label>
  </div>`

export function servicesEditor(ctx) {
  const { state, ui } = ctx
  const prefs = state.prefs
  const mine = new Set(prefs.services.map(service => service.id))
  const providers = ui.providers?.region === prefs.region ? ui.providers.items : null
  return html`
    <div class="list-group">
      <div class="list inset">
        ${switchRow('Free movies (with ads)', 'Tubi, Pluto TV, YouTube Free, Plex, The Roku Channel and more.', prefs.includeFree, 'include-free')}
        ${switchRow('Only show what I can watch', 'Discover and Tonight only show movies on these services.', prefs.servicesOnly, 'services-only')}
      </div>
    </div>
    <div class="list-group">
      <div class="list-header">Your subscriptions · ${prefs.services.length} selected</div>
      ${providers ? html`
        <div class="list inset">
          ${providers.map(provider => html`
            <button class="row row-check provider-row" data-action="pref-service" data-id="${provider.id}" role="menuitemcheckbox" aria-checked="${String(mine.has(provider.id))}">
              ${provider.logo ? html`<img class="provider-logo" src="${provider.logo}" alt="">` : html`<span class="provider-logo">${icon('tv')}</span>`}
              <span class="row-title">${provider.name}</span>
              <span class="row-accessory check">${mine.has(provider.id) ? icon('check') : ''}</span>
            </button>`)}
        </div>` : ui.providers?.error ? html`<p class="muted center">${ui.providers.error}</p>` : html`<div class="center pad">${spinner('Loading services')}</div>`}
      <div class="list-footer">Services available in ${REGIONS[prefs.region] || prefs.region}. Availability from JustWatch via TMDB.</div>
    </div>`
}

const checkRow = (label, selected, action, value, detail = '') => html`
  <button class="row row-check" data-action="${action}" data-value="${value ?? ''}" role="menuitemcheckbox" aria-checked="${String(selected)}">
    <span class="row-text"><span class="row-title">${label}</span>${detail ? html`<span class="row-subtitle">${detail}</span>` : ''}</span>
    <span class="row-accessory check">${selected ? icon('check') : ''}</span>
  </button>`

const segmentedChoice = (options, current, action) => html`
  <div class="segmented-wrap">
    <div class="segmented wide" role="tablist">
      ${options.map(([value, label]) => html`<button role="tab" class="${current === value ? 'on' : ''}" aria-selected="${String(current === value)}" data-action="${action}" data-value="${value}">${label}</button>`)}
    </div>
  </div>`

export function genresList(state) {
  const genres = Object.values(GENRES).sort()
  const only = state.prefs.genreMode === 'only'
  return html`
    ${segmentedChoice([['prefer', 'Prefer These'], ['only', 'Only These']], state.prefs.genreMode, 'pref-genre-mode')}
    <div class="list-group">
      <div class="list-header">Favorites · ${state.prefs.genres.length}/${LIMITS.genres}</div>
      <div class="list inset">${genres.map(genre => checkRow(genre, state.prefs.genres.includes(genre), 'pref-genre', genre, genreState(state, genre) === 'hidden' ? 'Hidden — selecting moves it to favorites' : ''))}</div>
      <div class="list-footer">${only ? 'Discover only shows movies in these genres.' : 'Discover mixes in more of these, plus everything else you haven’t hidden.'}</div>
    </div>`
}

export function hiddenGenresList(state) {
  const genres = Object.values(GENRES).sort()
  return html`
    <div class="list-group">
      <div class="list-header">Never show · ${state.prefs.excludedGenres.length}/${LIMITS.excludedGenres}</div>
      <div class="list inset">${genres.map(genre => checkRow(genre, state.prefs.excludedGenres.includes(genre), 'pref-genre-hidden', genre, genreState(state, genre) === 'favorite' ? 'Favorite — selecting hides it instead' : ''))}</div>
      <div class="list-footer">Movies with any of these genres won’t appear in Discover, Trending or Tonight.</div>
    </div>`
}

export function peopleEditor(ctx) {
  const { state, ui } = ctx
  const people = state.prefs.people
  const selectedIds = new Set(people.map(person => person.id))
  const results = ui.people.results
  return html`
    <div class="search-field-wrap">
      <label class="search-field">
        ${icon('search')}
        <input type="search" data-people-search placeholder="Search actors or directors" enterkeyhint="search" autocomplete="off" value="${ui.people.query}" aria-label="Search actors or directors">
      </label>
    </div>
    <div data-people-results>${peopleResults(ui, selectedIds)}</div>
    <div class="list-group">
      <div class="list-header">Your Favorites · ${people.length}/${LIMITS.people}</div>
      ${people.length ? html`
        <div class="list inset">
          ${people.map(person => html`
            <div class="row">
              <span class="row-text"><span class="row-title">${person.name}</span><span class="row-subtitle">${person.role}</span></span>
              <button class="row-remove" data-action="pref-person-remove" data-name="${person.name}" aria-label="Remove ${person.name}">${icon('xmark')}</button>
            </div>`)}
        </div>` : html`<div class="list inset"><div class="row"><span class="row-subtitle wrap">Search above to add people whose movies you love.</span></div></div>`}
    </div>`
}

export function peopleResults(ui, selectedIds) {
  const results = ui.people.results
  if (ui.people.loading) return html`<div class="center pad">${spinner('Searching')}</div>`
  if (ui.people.error) return html`<p class="muted center">${ui.people.error}</p>`
  if (!results) return ''
  if (!results.length) return html`<p class="muted center">No actors or directors found.</p>`
  return html`
    <div class="list-group">
      <div class="list inset">
        ${results.map(person => html`
          <button class="row row-check person-row" data-action="pref-person" data-id="${person.id}">
            ${person.photo ? html`<img class="person-photo" src="${imageUrl(person.photo, 'w92')}" alt="" loading="lazy">` : html`<span class="person-photo">${icon('person')}</span>`}
            <span class="row-text"><span class="row-title">${person.name}</span><span class="row-subtitle">${person.role}</span></span>
            <span class="row-accessory check">${selectedIds.has(person.id) ? icon('check') : icon('plus')}</span>
          </button>`)}
      </div>
    </div>`
}

const pages = {
  genres: { title: 'Favorite Genres', body: ctx => genresList(ctx.state) },
  'hidden-genres': { title: 'Hidden Genres', body: ctx => hiddenGenresList(ctx.state) },
  people: { title: 'Actors & Directors', body: ctx => peopleEditor(ctx) },
  services: { title: 'My Services', body: ctx => servicesEditor(ctx) },
  region: {
    title: 'Streaming Region',
    body: ({ state }) => html`
      <div class="list-group">
        <div class="list inset">${Object.entries(REGIONS).map(([code, name]) => checkRow(name, state.prefs.region === code, 'pref-region', code))}</div>
        <div class="list-footer">Where-to-watch results and streaming badges use this country.</div>
      </div>`,
  },
  rating: {
    title: 'Content Rating',
    body: ({ state }) => html`
      ${segmentedChoice([['max', 'Up To'], ['only', 'Only']], state.prefs.ratingMode, 'pref-rating-mode')}
      <div class="list-group">
        <div class="list inset">${MAX_RATINGS.map(item => checkRow(item.value ? (state.prefs.ratingMode === 'only' ? `${item.label} only` : `Up to ${item.label}`) : item.label, state.prefs.maxRating === item.value, 'pref-rating', item.value, item.detail))}</div>
        <div class="list-footer">${state.prefs.ratingMode === 'only' ? 'Shows only movies with exactly this US rating.' : 'Shows movies with this US rating and everything below it.'} Movies without a US rating are hidden when a rating is chosen.</div>
      </div>`,
  },
}

export function profileScreen(ctx) {
  const page = pages[ctx.ui.profilePage]
  if (!page) return profileHome(ctx)
  return html`${pushedTitle(page.title, 'Profile', 'profile-back')}<div class="pushed-body">${page.body(ctx)}</div>`
}

export function signInSheet(ctx) {
  const { ui } = ctx
  return html`
    <div class="sheet-content signin">
      <img class="signin-logo" src="/assets/wannawatch-mark.png" alt="">
      <h2>Sign in to WannaWatch</h2>
      <p class="muted">Keep your watchlist, ratings and taste profile in sync on every device.</p>
      <button class="btn btn-large btn-plain-outline" data-action="signin-google"><span class="google-g">G</span> Continue with Google</button>
      <div class="divider"><span>or</span></div>
      <form class="email-form" data-signin-form>
        <input type="email" name="email" placeholder="Email address" autocomplete="email" required aria-label="Email address">
        <button class="btn btn-large btn-filled" type="submit" ${ui.signin.busy ? 'disabled' : ''}>${ui.signin.busy ? 'Sending…' : 'Email Me a Sign-In Link'}</button>
      </form>
      ${ui.signin.sent ? html`<p class="notice success">${icon('check')} Check your inbox for a sign-in link.</p>` : ''}
      ${ui.signin.error ? html`<p class="notice error">${ui.signin.error}</p>` : ''}
      <p class="fine-print">WannaWatch works without an account. Signing in only adds syncing.</p>
    </div>`
}
