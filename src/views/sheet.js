import { REGIONS, TIPS } from '../constants.js'
import { html } from '../lib/html.js'
import { t } from '../i18n.js'
import { icon } from '../lib/icons.js'
import { libraryEntry, tipVisible } from '../store.js'
import { imageUrl } from '../tmdb.js'
import { genreLine, metaLine, poster, posterUrl, spinner, stars, tipCard } from './common.js'

function providerGroup(title, items, mine = new Set()) {
  if (!items?.length) return ''
  return html`
    <div class="list-group">
      <div class="list-header">${t(title)}</div>
      <div class="list inset">
        ${items.map(item => html`
          <a class="row row-link" data-action="watch-start" href="${item.url}" target="_blank" rel="noopener noreferrer">
            ${item.logo ? html`<img class="provider-logo" src="${item.logo}" alt="">` : html`<span class="provider-logo">${icon('tv')}</span>`}
            <span class="row-text"><span class="row-title">${item.name}</span>${mine.has(item.id) ? html`<span class="row-subtitle tint">${t('Your service')}</span>` : item.kind === 'ads' ? html`<span class="row-subtitle">${t('Free with ads')}</span>` : item.kind === 'free' ? html`<span class="row-subtitle">${t('Free')}</span>` : ''}</span>
            <span class="row-accessory">${icon('external')}</span>
          </a>`)}
      </div>
    </div>`
}

function providerStrip(items) {
  const unique = items.filter((item, index) => items.findIndex(other => other.id === item.id) === index)
  if (!unique.length) return ''
  return html`
    <div class="list-group">
      <div class="list-header">${t('Rent or Buy')}</div>
      <div class="provider-strip">
        ${unique.map(item => html`
          <a class="provider-chip" data-action="watch-start" href="${item.url}" target="_blank" rel="noopener noreferrer" title="${item.name}">
            ${item.logo ? html`<img src="${item.logo}" alt="">` : icon('tv')}<span>${item.name.replace(/ (Store|Movies|Video)$/, '')}</span>
          </a>`)}
      </div>
    </div>`
}

function whereToWatch(movie, region, prefs = {}) {
  const mine = new Set((prefs.services || []).map(service => service.id))
  const providers = movie.details?.providers
  if (!providers) return ''
  const any = providers.stream.length || providers.rent.length || providers.buy.length
  return html`
    <section class="sheet-section">
      <h3 class="section-title">${t('Where to Watch')} <small>${t(REGIONS[region] || region)}</small></h3>
      ${any ? html`${providerGroup('Stream', [...providers.stream].sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id))), mine)}${providerStrip([...providers.rent, ...providers.buy])}`
        : html`<p class="muted">${t('Not available to stream in {region} right now.', { region: t(REGIONS[region] || region) })}</p>`}
      <p class="fine-print">${t('Availability from')} <a href="${providers.link}" target="_blank" rel="noopener noreferrer">${t('JustWatch via TMDB')}</a>.</p>
    </section>`
}

function castSection(movie) {
  const details = movie.details
  if (!details) return ''
  const directors = details.directors.map(person => person.name).join(', ')
  return html`
    ${directors ? html`<p class="credit"><span>${t('Directed by')}</span> ${directors}</p>` : ''}
    ${details.cast.length ? html`
      <section class="sheet-section">
        <h3 class="section-title">${t('Cast')}</h3>
        <div class="cast-scroller">
          ${details.cast.slice(0, 12).map(person => html`
            <div class="cast">
              ${person.photo ? html`<img src="${imageUrl(person.photo, 'w185')}" alt="" loading="lazy">` : html`<span class="cast-empty">${person.name.split(' ').map(part => part[0]).slice(0, 2).join('')}</span>`}
              <strong>${person.name}</strong>
              <small>${person.character}</small>
            </div>`)}
        </div>
      </section>` : ''}`
}

export function movieSheet(ctx) {
  const { state, ui } = ctx
  const movie = ui.sheet.movie
  const entry = libraryEntry(state, movie)
  const onWatchlist = entry?.status === 'watchlist'
  const seen = entry?.status === 'seen'
  const details = movie.details
  const backdrop = imageUrl(movie.backdrop, 'w1280') || posterUrl(movie, 'w780')
  return html`
    <div class="sheet-content movie-sheet">
      ${ui.sheet.tonight ? html`
        <div class="tonight-banner">
          <span>${icon('wand')} Tonight’s Pick</span>
          <button class="link-btn" data-action="tonight-another" ${ui.tonightLoading ? 'disabled' : ''}>${ui.tonightLoading ? 'Picking…' : 'Pick Another'}</button>
        </div>` : ui.sheet.watchlistPick ? html`
        <div class="tonight-banner">
          <span>${icon('bookmarkFill')} From Your Watchlist</span>
          <button class="link-btn" data-action="watchlist-pick">${t('Pick Another')}</button>
        </div>` : ''}
      <div class="hero ${ui.sheet.trailer ? 'playing' : ''}">
        ${ui.sheet.trailer && details?.trailer
          ? html`<iframe src="https://www.youtube-nocookie.com/embed/${details.trailer}?autoplay=1&rel=0&playsinline=1" title="${t('Trailer for {title}', { title: movie.title })}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`
          : html`${backdrop ? html`<img class="hero-img" src="${backdrop}" alt="">` : ''}<div class="hero-shade"></div>
            ${details?.trailer ? html`<button class="hero-play" data-action="trailer" aria-label="${t('Play trailer')}">${icon('play')}</button>` : ''}`}
      </div>
      <div class="sheet-body">
        <div class="title-block">
          ${poster(movie, 'w185', 'title-poster')}
          <div>
            <h2>${movie.title}</h2>
            <p class="muted">${metaLine(movie)}</p>
            <p class="muted">${genreLine(movie)}</p>
            ${movie.voteAverage ? html`<p class="tmdb-score">${icon('starFill')} <b>${movie.voteAverage.toFixed(1)}</b> <span>TMDB · ${Intl.NumberFormat('en', { notation: 'compact' }).format(movie.voteCount || 0)} votes</span></p>` : ''}
          </div>
        </div>

        <div class="button-row">
          <button class="btn ${onWatchlist ? 'btn-tinted' : 'btn-filled'}" data-action="toggle-watchlist">
            ${icon(onWatchlist ? 'check' : 'plus')}<span>${onWatchlist ? t('On Watchlist') : t('Watchlist')}</span>
          </button>
          ${details?.trailer && !ui.sheet.trailer ? html`<button class="btn btn-gray" data-action="trailer">${icon('play')}<span>${t('Trailer')}</span></button>` : ''}
        </div>

        ${details?.tagline ? html`<p class="tagline">${details.tagline}</p>` : ''}
        ${movie.overview ? html`<p class="overview">${movie.overview}</p>` : ''}

        ${tipVisible(state, TIPS.sheet.id) ? html`<div class="sheet-tip">${tipCard(TIPS.sheet)}</div>` : ''}
        <section class="sheet-section">
          <h3 class="section-title">${t('Have You Seen It?')}</h3>
          <div class="list inset">
            <div class="row seen-row">
              <div class="segmented" role="group" aria-label="${t('Your reaction')}">
                <button class="${entry?.reaction === 'seen-like' ? 'on' : ''}" data-action="seen" data-reaction="seen-like">${icon('heartFill')} ${t('Loved It')}</button>
                <button class="${entry?.reaction === 'seen-dislike' ? 'on' : ''}" data-action="seen" data-reaction="seen-dislike">${icon('thumbsDown')} ${t('Not for Me')}</button>
              </div>
            </div>
            <div class="row">
              <span class="row-title">${t('Your Rating')}</span>
              ${stars(entry?.rating)}
            </div>
            ${seen ? html`<button class="row row-button destructive" data-action="clear-seen">${t('Mark as Not Seen')}</button>` : ''}
          </div>
        </section>

        ${details ? html`${whereToWatch(movie, state.prefs.region, state.prefs)}${castSection(movie)}` : ui.sheet.error
          ? html`<p class="muted center">${ui.sheet.error}</p>`
          : html`<div class="center pad">${spinner('Loading details')}</div>`}

        ${details?.review ? html`
          <section class="sheet-section">
            <h3 class="section-title">${t('Review')}</h3>
            <blockquote class="review">
              <p>${details.review.text.length > 420 ? `${details.review.text.slice(0, 420).trimEnd()}…` : details.review.text}</p>
              <footer>${details.review.author}${details.review.rating ? ` · ${details.review.rating}/10` : ''}</footer>
            </blockquote>
          </section>` : ''}

        <p class="fine-print center attribution">${t('Movie data from')} <a href="https://www.themoviedb.org/movie/${movie.id}" target="_blank" rel="noopener noreferrer">TMDB</a>. ${t('This product uses the TMDB API but is not endorsed or certified by TMDB.')}</p>
      </div>
    </div>`
}

export function sheetFrame(content, { label, closeLabel = 'Done' } = {}) {
  return html`
    <div class="sheet-backdrop" data-action="close-sheet"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${t(label)}">
      <div class="sheet-handle" data-sheet-handle><span class="grabber"></span><button class="sheet-done" data-action="close-sheet">${t(closeLabel)}</button></div>
      <div class="sheet-scroll" data-sheet-scroll>${content}</div>
    </div>`
}
