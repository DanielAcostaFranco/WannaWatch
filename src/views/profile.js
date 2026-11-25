import { GENRES, LIMITS, MAX_RATINGS, REGIONS, TIPS } from '../constants.js'
import { html } from '../lib/html.js'
import { t } from '../i18n.js'
import { icon } from '../lib/icons.js'
import { genreState, seenEntries, tipVisible, watchlistEntries } from '../store.js'
import { ratingSummary, tasteSummary } from '../recommendations.js'
import { imageUrl } from '../tmdb.js'
import { detectLanguage, LANGUAGES, languageName } from '../i18n.js'
import { largeTitle, pushedTitle, spinner, tipCard } from './common.js'

const summary = (items, empty = 'None') => { const list = items.map(item => t(item)); return list.length ? (list.length > 2 ? `${list.slice(0, 2).join(', ')} +${list.length - 2}` : list.join(', ')) : t(empty) }

const navRow = (iconName, tone, title, value, page) => html`
  <button class="row row-nav" data-action="profile-page" data-page="${page}">
    <span class="row-icon tone-${tone}">${icon(iconName)}</span>
    <span class="row-title">${t(title)}</span>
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
          <span class="row-text"><span class="row-title">${t('Sign In')}</span><span class="row-subtitle">${t('Sync your watchlist and taste across devices')}</span></span>
          <span class="row-accessory">${icon('chevronRight')}</span>
        </button>
      </div>`
  }
  const name = user.user_metadata?.full_name || user.user_metadata?.name || user.email || t('Signed in')
  return html`
    <div class="list inset">
      <div class="row account-row">
        <span class="avatar filled">${(name[0] || '?').toUpperCase()}</span>
        <span class="row-text"><span class="row-title">${name}</span><span class="row-subtitle">${ctx.ui.syncing ? t('Syncing…') : `${t('Synced')}${user.email && user.email !== name ? ` · ${user.email}` : ''}`}</span></span>
      </div>
    </div>`
}

export function profileHome(ctx) {
  const { state, user } = ctx
  const prefs = state.prefs
  const hideR = prefs.ratingMode !== 'only' && ['G', 'PG', 'PG-13'].includes(prefs.maxRating)
  const ratingLabel = ratingSummary(prefs)
  const learned = tasteSummary(state)
  const favoriteLabel = prefs.genres.length ? (prefs.genreMode === 'only' ? t('Only {list}', { list: summary(prefs.genres) }) : summary(prefs.genres)) : t('None')
  return html`
    ${largeTitle('Profile')}
    ${tipVisible(state, TIPS.profile.id) ? tipCard(TIPS.profile) : ''}
    ${account(ctx)}
    <div class="stat-grid">
      <button class="stat" data-action="tab" data-tab="library" data-segment="watchlist"><strong>${watchlistEntries(state).length}</strong><span>${t('To Watch')}</span></button>
      <button class="stat" data-action="tab" data-tab="library" data-segment="seen"><strong>${seenEntries(state).length}</strong><span>${t('Watched')}</span></button>
      <div class="stat"><strong>${state.decided.length}</strong><span>${t('Swiped')}</span></div>
    </div>
    <div class="list-group">
      <div class="list-header">${t('Your Taste')}</div>
      <div class="list inset">
        ${navRow('masks', 'purple', 'Favorite Genres', favoriteLabel, 'genres')}
        ${navRow('xmark', 'red', 'Hidden Genres', summary(prefs.excludedGenres), 'hidden-genres')}
        ${navRow('people', 'orange', 'Actors & Directors', summary(prefs.people.map(person => person.name)), 'people')}
      </div>
      <div class="list-footer">${t('These steer what Discover shows you. Hidden genres never appear in Discover, Trending or Tonight.')}</div>
    </div>
    <div class="list-group">
      <div class="list-header">${t('What WannaWatch Learned')}</div>
      <div class="list inset">
        <div class="row"><span class="row-title">${t('You enjoy')}</span><span class="row-value wrap-value">${learned.likes.length ? learned.likes.map(item => t(item)).join(', ') : t('Still learning…')}</span></div>
        <div class="row"><span class="row-title">${t('Not your thing')}</span><span class="row-value wrap-value">${learned.dislikes.length ? learned.dislikes.map(item => t(item)).join(', ') : '—'}</span></div>
      </div>
      <div class="list-footer">${t('Learned from {n} swipes and ratings. Loving or rating a movie teaches more than passing on it.', { n: learned.signals })}</div>
    </div>
    <div class="list-group">
      <div class="list-header">${t('Discovery')}</div>
      <div class="list inset">
        ${navRow('play', 'blue', 'My Services', servicesSummary(prefs), 'services')}
        ${navRow('globe', 'indigo', 'Language', state.prefs.language ? languageName(state.prefs.language) : t('Automatic'), 'language')}
        ${navRow('tv', 'green', 'Streaming Region', t(REGIONS[prefs.region] || prefs.region), 'region')}
        <div class="row row-nav">
          <span class="row-icon tone-red">${icon('shield')}</span>
          <span class="row-title">${t('Hide R-Rated Movies')}</span>
          <span class="row-value"></span>
          <label class="switch"><input type="checkbox" data-hide-r ${hideR ? 'checked' : ''} aria-label="${t('Hide R-rated and 18+ movies')}"><span></span></label>
        </div>
        ${navRow('shield', 'gray', 'Content Rating', ratingLabel, 'rating')}
      </div>
      <div class="list-footer">${hideR ? t('R, NC-17 and adult movies are hidden from Discover, Search and Tonight.') : t('Adult (18+) content is always hidden. Use Content Rating to show only certain ratings.')}</div>
    </div>
    <div class="list-group">
      <div class="list inset">
        <button class="row row-button" data-action="retrain">${t('Reset Taste Profile')}</button>
        <button class="row row-button" data-action="reset-tips">${t('Show Tips Again')}</button>
        <button class="row row-button destructive" data-action="erase">${t('Erase All Data')}</button>
        ${user ? html`<button class="row row-button destructive" data-action="signout">${t('Sign Out')}</button>` : ''}
      </div>
      <div class="list-footer">${t('Resetting your taste keeps your watchlist and ratings. Erasing removes everything stored on this device.')}</div>
    </div>
    <p class="fine-print center attribution">${t('Movie data and images from')} <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer">TMDB</a>. ${t('Streaming availability from JustWatch. This product uses the TMDB API but is not endorsed or certified by TMDB.')}</p>`
}

function servicesSummary(prefs) {
  const names = prefs.services.map(service => service.name)
  if (prefs.includeFree) names.push('Free')
  return names.length ? (prefs.servicesOnly ? t('Only {list}', { list: summary(names) }) : summary(names)) : t('Not set')
}

const switchRow = (label, detail, on, action) => html`
  <div class="row">
    <span class="row-text"><span class="row-title">${t(label)}</span>${detail ? html`<span class="row-subtitle wrap">${t(detail)}</span>` : ''}</span>
    <label class="switch"><input type="checkbox" data-switch="${action}" ${on ? 'checked' : ''} aria-label="${t(label)}"><span></span></label>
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
      <div class="list-header">${t('Your subscriptions · {n} selected', { n: prefs.services.length })}</div>
      ${providers ? html`
        <div class="list inset">
          ${providers.map(provider => html`
            <button class="row row-check provider-row" data-action="pref-service" data-id="${provider.id}" role="menuitemcheckbox" aria-checked="${String(mine.has(provider.id))}">
              ${provider.logo ? html`<img class="provider-logo" src="${provider.logo}" alt="">` : html`<span class="provider-logo">${icon('tv')}</span>`}
              <span class="row-title">${provider.name}</span>
              <span class="row-accessory check">${mine.has(provider.id) ? icon('check') : ''}</span>
            </button>`)}
        </div>` : ui.providers?.error ? html`<p class="muted center">${ui.providers.error}</p>` : html`<div class="center pad">${spinner('Loading services')}</div>`}
      <div class="list-footer">${t('Services available in {region}. Availability from JustWatch via TMDB.', { region: t(REGIONS[prefs.region] || prefs.region) })}</div>
    </div>`
}

const checkRow = (label, selected, action, value, detail = '') => html`
  <button class="row row-check" data-action="${action}" data-value="${value ?? ''}" role="menuitemcheckbox" aria-checked="${String(selected)}">
    <span class="row-text"><span class="row-title">${t(label)}</span>${detail ? html`<span class="row-subtitle">${t(detail)}</span>` : ''}</span>
    <span class="row-accessory check">${selected ? icon('check') : ''}</span>
  </button>`

const segmentedChoice = (options, current, action) => html`
  <div class="segmented-wrap">
    <div class="segmented wide" role="tablist">
      ${options.map(([value, label]) => html`<button role="tab" class="${current === value ? 'on' : ''}" aria-selected="${String(current === value)}" data-action="${action}" data-value="${value}">${t(label)}</button>`)}
    </div>
  </div>`

export function genresList(state) {
  const genres = Object.values(GENRES).sort((a, b) => t(a).localeCompare(t(b)))
  const only = state.prefs.genreMode === 'only'
  return html`
    ${segmentedChoice([['prefer', 'Prefer These'], ['only', 'Only These']], state.prefs.genreMode, 'pref-genre-mode')}
    <div class="list-group">
      <div class="list-header">${t('Favorites')} · ${state.prefs.genres.length}/${LIMITS.genres}</div>
      <div class="list inset">${genres.map(genre => checkRow(genre, state.prefs.genres.includes(genre), 'pref-genre', genre, genreState(state, genre) === 'hidden' ? 'Hidden — selecting moves it to favorites' : ''))}</div>
      <div class="list-footer">${only ? t('Discover only shows movies in these genres.') : t('Discover mixes in more of these, plus everything else you haven’t hidden.')}</div>
    </div>`
}

export function hiddenGenresList(state) {
  const genres = Object.values(GENRES).sort((a, b) => t(a).localeCompare(t(b)))
  return html`
    <div class="list-group">
      <div class="list-header">${t('Never show')} · ${state.prefs.excludedGenres.length}/${LIMITS.excludedGenres}</div>
      <div class="list inset">${genres.map(genre => checkRow(genre, state.prefs.excludedGenres.includes(genre), 'pref-genre-hidden', genre, genreState(state, genre) === 'favorite' ? 'Favorite — selecting hides it instead' : ''))}</div>
      <div class="list-footer">${t('Movies with any of these genres won’t appear in Discover, Trending or Tonight.')}</div>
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
        <input type="search" data-people-search placeholder="${t('Search actors or directors')}" enterkeyhint="search" autocomplete="off" value="${ui.people.query}" aria-label="${t('Search actors or directors')}">
      </label>
    </div>
    <div data-people-results>${peopleResults(ui, selectedIds)}</div>
    <div class="list-group">
      <div class="list-header">${t('Your Favorites')} · ${people.length}/${LIMITS.people}</div>
      ${people.length ? html`
        <div class="list inset">
          ${people.map(person => html`
            <div class="row">
              <span class="row-text"><span class="row-title">${person.name}</span><span class="row-subtitle">${t(person.role)}</span></span>
              <button class="row-remove" data-action="pref-person-remove" data-name="${person.name}" aria-label="${t('Remove {name}', { name: person.name })}">${icon('xmark')}</button>
            </div>`)}
        </div>` : html`<div class="list inset"><div class="row"><span class="row-subtitle wrap">${t('Search above to add people whose movies you love.')}</span></div></div>`}
    </div>`
}

export function peopleResults(ui, selectedIds) {
  const results = ui.people.results
  if (ui.people.loading) return html`<div class="center pad">${spinner('Searching')}</div>`
  if (ui.people.error) return html`<p class="muted center">${ui.people.error}</p>`
  if (!results) return ''
  if (!results.length) return html`<p class="muted center">${t('No actors or directors found.')}</p>`
  return html`
    <div class="list-group">
      <div class="list inset">
        ${results.map(person => html`
          <button class="row row-check person-row" data-action="pref-person" data-id="${person.id}">
            ${person.photo ? html`<img class="person-photo" src="${imageUrl(person.photo, 'w92')}" alt="" loading="lazy">` : html`<span class="person-photo">${icon('person')}</span>`}
            <span class="row-text"><span class="row-title">${person.name}</span><span class="row-subtitle">${t(person.role)}</span></span>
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
  language: {
    title: 'Language',
    body: ({ state }) => html`
      <div class="list-group">
        <div class="list inset">
          ${checkRow('Automatic', !state.prefs.language, 'pref-language', '', t('Same as this device: {language}', { language: languageName(detectLanguage(navigator.languages || [navigator.language])) }))}
          ${LANGUAGES.map(language => checkRow(language.name, state.prefs.language === language.code, 'pref-language', language.code))}
        </div>
        <div class="list-footer">${t('Changes the app and movie titles, summaries and trailers where TMDB has them.')}</div>
      </div>`,
  },
  region: {
    title: 'Streaming Region',
    body: ({ state }) => html`
      <div class="list-group">
        <div class="list inset">${Object.entries(REGIONS).map(([code, name]) => checkRow(name, state.prefs.region === code, 'pref-region', code))}</div>
        <div class="list-footer">${t('Where-to-watch results and streaming badges use this country.')}</div>
      </div>`,
  },
  rating: {
    title: 'Content Rating',
    body: ({ state }) => html`
      ${segmentedChoice([['max', 'Up To'], ['only', 'Only']], state.prefs.ratingMode, 'pref-rating-mode')}
      <div class="list-group">
        <div class="list inset">${MAX_RATINGS.map(item => checkRow(item.value ? (state.prefs.ratingMode === 'only' ? t('{rating} only', { rating: item.label }) : t('Up to {rating}', { rating: item.label })) : item.label, state.prefs.maxRating === item.value, 'pref-rating', item.value, item.detail))}</div>
        <div class="list-footer">${state.prefs.ratingMode === 'only' ? t('Shows only movies with exactly this US rating.') : t('Shows movies with this US rating and everything below it.')} ${t('Movies without a US rating are hidden when a rating is chosen.')}</div>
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
      <h2>${t('Sign in to WannaWatch')}</h2>
      <p class="muted">${t('Keep your watchlist, ratings and taste profile in sync on every device.')}</p>
      <button class="btn btn-large btn-plain-outline" data-action="signin-google"><span class="google-g">G</span> ${t('Continue with Google')}</button>
      <div class="divider"><span>${t('or')}</span></div>
      <form class="email-form" data-signin-form>
        <input type="email" name="email" placeholder="${t('Email address')}" autocomplete="email" required aria-label="${t('Email address')}">
        <button class="btn btn-large btn-filled" type="submit" ${ui.signin.busy ? 'disabled' : ''}>${ui.signin.busy ? t('Sending…') : t('Email Me a Sign-In Link')}</button>
      </form>
      ${ui.signin.sent ? html`<p class="notice success">${icon('check')} ${t('Check your inbox for a sign-in link.')}</p>` : ''}
      ${ui.signin.error ? html`<p class="notice error">${ui.signin.error}</p>` : ''}
      <p class="fine-print">${t('WannaWatch works without an account. Signing in only adds syncing.')}</p>
    </div>`
}
