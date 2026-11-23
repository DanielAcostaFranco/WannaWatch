import { COUNTRIES, GENRES, LIMITS, MAX_RATINGS, REGIONS } from '../constants.js'
import { html } from '../lib/html.js'
import { icon } from '../lib/icons.js'
import { seenEntries, watchlistEntries } from '../store.js'
import { imageUrl } from '../tmdb.js'
import { largeTitle, pushedTitle, spinner } from './common.js'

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
  const ratingLabel = MAX_RATINGS.find(item => item.value === prefs.maxRating)?.label || 'Any rating'
  return html`
    ${largeTitle('Profile')}
    ${account(ctx)}
    <div class="stat-grid">
      <button class="stat" data-action="tab" data-tab="library" data-segment="watchlist"><strong>${watchlistEntries(state).length}</strong><span>To Watch</span></button>
      <button class="stat" data-action="tab" data-tab="library" data-segment="seen"><strong>${seenEntries(state).length}</strong><span>Watched</span></button>
      <div class="stat"><strong>${state.decided.length}</strong><span>Swiped</span></div>
    </div>
    <div class="list-group">
      <div class="list-header">Your Taste</div>
      <div class="list inset">
        ${navRow('masks', 'purple', 'Genres', summary(prefs.genres), 'genres')}
        ${navRow('people', 'orange', 'Actors & Directors', summary(prefs.people.map(person => person.name)), 'people')}
        ${navRow('globe', 'blue', 'Countries', summary(prefs.countries.map(code => COUNTRIES[code] || code), 'Anywhere'), 'countries')}
      </div>
      <div class="list-footer">These steer what Discover shows you. Every swipe and rating also teaches your profile.</div>
    </div>
    <div class="list-group">
      <div class="list-header">Discovery</div>
      <div class="list inset">
        ${navRow('tv', 'green', 'Streaming Region', REGIONS[prefs.region] || prefs.region, 'region')}
        ${navRow('shield', 'gray', 'Maximum Rating', ratingLabel, 'rating')}
      </div>
    </div>
    <div class="list-group">
      <div class="list inset">
        <button class="row row-button" data-action="retrain">Reset Taste Profile</button>
        <button class="row row-button destructive" data-action="erase">Erase All Data</button>
        ${user ? html`<button class="row row-button destructive" data-action="signout">Sign Out</button>` : ''}
      </div>
      <div class="list-footer">Resetting your taste keeps your watchlist and ratings. Erasing removes everything stored on this device.</div>
    </div>
    <p class="fine-print center attribution">Movie data and images from <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer">TMDB</a>. Streaming availability from JustWatch. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>`
}

const checkRow = (label, selected, action, value, detail = '') => html`
  <button class="row row-check" data-action="${action}" data-value="${value ?? ''}" role="menuitemcheckbox" aria-checked="${String(selected)}">
    <span class="row-text"><span class="row-title">${label}</span>${detail ? html`<span class="row-subtitle">${detail}</span>` : ''}</span>
    <span class="row-accessory check">${selected ? icon('check') : ''}</span>
  </button>`

export function genresList(state) {
  const genres = Object.values(GENRES).sort()
  return html`
    <div class="list-group">
      <div class="list-header">Pick up to ${LIMITS.genres} · ${state.prefs.genres.length} selected</div>
      <div class="list inset">${genres.map(genre => checkRow(genre, state.prefs.genres.includes(genre), 'pref-genre', genre))}</div>
    </div>`
}

export function countriesList(state) {
  return html`
    <div class="list-group">
      <div class="list-header">Films made in · ${state.prefs.countries.length}/${LIMITS.countries}</div>
      <div class="list inset">${Object.entries(COUNTRIES).map(([code, name]) => checkRow(name, state.prefs.countries.includes(code), 'pref-country', code))}</div>
      <div class="list-footer">Adds a lane of films from these countries to your Discover mix.</div>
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
  genres: { title: 'Genres', body: ctx => genresList(ctx.state) },
  people: { title: 'Actors & Directors', body: ctx => peopleEditor(ctx) },
  countries: { title: 'Countries', body: ctx => countriesList(ctx.state) },
  region: {
    title: 'Streaming Region',
    body: ({ state }) => html`
      <div class="list-group">
        <div class="list inset">${Object.entries(REGIONS).map(([code, name]) => checkRow(name, state.prefs.region === code, 'pref-region', code))}</div>
        <div class="list-footer">Where-to-watch results and streaming badges use this country.</div>
      </div>`,
  },
  rating: {
    title: 'Maximum Rating',
    body: ({ state }) => html`
      <div class="list-group">
        <div class="list inset">${MAX_RATINGS.map(item => checkRow(item.label, state.prefs.maxRating === item.value, 'pref-rating', item.value, item.detail))}</div>
        <div class="list-footer">Uses US MPA ratings. Movies without a US rating are hidden when a limit is set.</div>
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
