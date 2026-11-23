import { GENRES, LIMITS } from '../constants.js'
import { html } from '../lib/html.js'
import { icon } from '../lib/icons.js'
import { calibrationScreen } from './discover.js'
import { peopleEditor } from './profile.js'

function welcome(ctx) {
  return html`
    <div class="onboarding welcome">
      <div class="welcome-art">
        <img class="welcome-mark" src="/assets/wannawatch-mark.png" alt="">
      </div>
      <div class="welcome-copy">
        <h1>Welcome to<br>WannaWatch</h1>
        <ul class="feature-list">
          <li><span class="feature-icon tone-red">${icon('sparkles')}</span><div><strong>Picks that learn</strong><p>Every swipe teaches WannaWatch what you love.</p></div></li>
          <li><span class="feature-icon tone-blue">${icon('tv')}</span><div><strong>Where to watch</strong><p>See which of your services is streaming it.</p></div></li>
          <li><span class="feature-icon tone-orange">${icon('wand')}</span><div><strong>Movie for tonight</strong><p>One tap when you can’t decide.</p></div></li>
        </ul>
      </div>
      <div class="onboard-footer">
        <button class="btn btn-large btn-filled" data-action="onboard-next" data-step="genres">Get Started</button>
        ${ctx.supabaseEnabled && !ctx.user ? html`<button class="link-btn" data-action="open-signin">I already have an account</button>` : ''}
      </div>
    </div>`
}

function genres(ctx) {
  const selected = ctx.state.prefs.genres
  return html`
    <div class="onboarding">
      <div class="onboard-bar">
        <button class="nav-back" data-action="onboard-next" data-step="welcome">${icon('chevronLeft')}<span>Back</span></button>
        <button class="link-btn" data-action="onboard-next" data-step="people">Skip</button>
      </div>
      <div class="onboard-head">
        <p class="eyebrow">Step 1 of 3</p>
        <h1>What do you love to watch?</h1>
        <p class="muted">Pick up to ${LIMITS.genres} genres.</p>
      </div>
      <div class="chip-grid">
        ${Object.values(GENRES).sort().map(genre => html`<button class="chip ${selected.includes(genre) ? 'on' : ''}" data-action="pref-genre" data-value="${genre}" aria-pressed="${String(selected.includes(genre))}">${selected.includes(genre) ? icon('check') : ''}${genre}</button>`)}
      </div>
      <div class="onboard-footer">
        <button class="btn btn-large btn-filled" data-action="onboard-next" data-step="people">${selected.length ? `Continue with ${selected.length}` : 'Continue'}</button>
      </div>
    </div>`
}

function people(ctx) {
  return html`
    <div class="onboarding">
      <div class="onboard-bar">
        <button class="nav-back" data-action="onboard-next" data-step="genres">${icon('chevronLeft')}<span>Back</span></button>
        <button class="link-btn" data-action="onboard-next" data-step="calibrate">Skip</button>
      </div>
      <div class="onboard-head">
        <p class="eyebrow">Step 2 of 3 · Optional</p>
        <h1>Any favorite actors or directors?</h1>
        <p class="muted">We’ll mix in more of their films.</p>
      </div>
      <div class="onboard-people">${peopleEditor(ctx)}</div>
      <div class="onboard-footer">
        <button class="btn btn-large btn-filled" data-action="onboard-next" data-step="calibrate">Continue</button>
      </div>
    </div>`
}

export function onboardingScreen(ctx) {
  const step = ctx.state.onboardingStep
  if (step === 'genres') return genres(ctx)
  if (step === 'people') return people(ctx)
  if (step === 'calibrate') return calibrationScreen(ctx)
  return welcome(ctx)
}
