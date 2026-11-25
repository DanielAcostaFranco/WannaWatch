import { formatLength, LENGTH_ANY, MOODS, TONIGHT_COMPANY, TONIGHT_LENGTH } from '../constants.js'
import { html } from '../lib/html.js'
import { t } from '../i18n.js'
import { icon } from '../lib/icons.js'
import { serviceName } from '../recommendations.js'
import { emptyState, genreLine, poster, reasonFor, spinner } from './common.js'

export const lengthPercent = minutes => (((minutes ?? LENGTH_ANY) - TONIGHT_LENGTH.min) / (LENGTH_ANY - TONIGHT_LENGTH.min)) * 100

const chip = (group, value, label, on) => html`
  <button class="chip small ${on ? 'on' : ''}" data-action="tonight-option" data-group="${group}" data-value="${value}" aria-pressed="${String(on)}">${t(label)}</button>`

export function tonightSheet(ctx) {
  const { state, ui } = ctx
  const sheet = ui.sheet
  const options = sheet.options
  return html`
    <div class="sheet-content tonight">
      <div class="tonight-head">
        <p class="eyebrow">${icon('wand')} Tonight</p>
        <h2>${t('Here’s what to watch')}</h2>
        <p class="muted">${t('Three picks for you. Tap a chip to fine-tune, or just pick one.')}</p>
      </div>
      <div class="chip-rows" role="group" aria-label="${t('Refine tonight’s picks')}">
        <div class="chip-row">${Object.entries(MOODS).map(([key, mood]) => chip('mood', key, mood.label, options.mood === key))}</div>
        <div class="chip-row">${Object.entries(TONIGHT_COMPANY).map(([key, company]) => chip('company', key, company.label, options.company === key))}</div>
      </div>
      <div class="length-slider">
        <div class="length-head"><span>${t('Length')}</span><strong data-length-label>${formatLength(options.maxMinutes)}</strong></div>
        <input type="range" data-tonight-length min="${TONIGHT_LENGTH.min}" max="${LENGTH_ANY}" step="${TONIGHT_LENGTH.step}" value="${options.maxMinutes ?? LENGTH_ANY}" style="--fill-pct:${lengthPercent(options.maxMinutes)}%" aria-label="${t('Maximum length')}">
        <div class="length-ends"><span>${t('Shorter')}</span><span>${t('Any length')}</span></div>
      </div>
      ${sheet.loading ? html`<div class="center pad">${spinner('Picking movies')}<p class="muted">${t('Finding the best fits…')}</p></div>`
        : sheet.error ? emptyState({ glyph: 'cloud', title: 'Couldn’t pick movies', body: sheet.error })
        : !sheet.picks.length ? emptyState({ glyph: 'sparkles', title: 'No picks for that combo', body: 'Try another chip, or swipe a few more movies so we learn your taste.' })
        : html`
          <div class="tonight-picks">
            ${sheet.picks.map((pick, index) => html`
              <article class="tonight-pick">
                <button class="tonight-pick-main" data-action="open-movie" data-id="${pick.movie.id}" aria-label="${pick.movie.title}">
                  ${poster(pick.movie, 'w342', 'tonight-poster')}
                  <span class="tonight-pick-text">
                    <span class="tonight-rank">${t(index === 0 ? 'Best match' : index === 1 ? 'Also great' : 'Something different')}</span>
                    <strong>${pick.movie.title}</strong>
                    <span class="muted">${[pick.movie.year, genreLine(pick.movie)].filter(Boolean).join(' · ')}</span>
                    <span class="tonight-reasons">${[...pick.reasons, reasonFor(pick.movie, state)].filter(Boolean).slice(0, 4).map(reason => html`<span>${t(reason)}</span>`)}</span>
                  </span>
                </button>
                ${pick.where.mine || pick.where.free || pick.movie.details?.providers?.stream?.[0] ? (() => {
                  const provider = pick.where.mine || pick.where.free || pick.movie.details.providers.stream[0]
                  return html`<a class="btn btn-filled tonight-watch" data-action="watch-start" data-id="${pick.movie.id}" href="${provider.url}" target="_blank" rel="noopener noreferrer">${provider.logo ? html`<img src="${provider.logo}" alt="">` : icon('play')}<span>${t('Watch on {service}', { service: serviceName(provider.name) })}</span></a>`
                })() : ''}
              </article>`)}
          </div>
          <button class="btn btn-gray tonight-more" data-action="tonight-more">${icon('refresh')}<span>${t('Show 3 More')}</span></button>`}
      ${!state.prefs.services.length && !state.prefs.includeFree ? html`
        <button class="tonight-hint" data-action="tonight-services">${icon('tv')}<span>${t('Tell us which streaming services you have, and picks will favor what you can watch right now.')}</span>${icon('chevronRight')}</button>` : ''}
    </div>`
}
