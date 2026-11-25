// Tiny i18n: English text is the key, so untranslated strings fall back to English automatically.
// t('How was {title}?', { title }) → '¿Qué tal estuvo Inception?'
import de from './locales/de.js'
import es from './locales/es.js'
import fr from './locales/fr.js'
import it from './locales/it.js'
import ja from './locales/ja.js'
import ko from './locales/ko.js'
import pt from './locales/pt.js'
import zh from './locales/zh.js'

// The most widely used languages that TMDB has good coverage for. Names are shown in their own language.
export const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
  { code: 'pt', name: 'Português' },
  { code: 'fr', name: 'Français' },
  { code: 'de', name: 'Deutsch' },
  { code: 'it', name: 'Italiano' },
  { code: 'ja', name: '日本語' },
  { code: 'zh', name: '中文' },
  { code: 'ko', name: '한국어' },
]
const DICTIONARIES = { de, es, fr, it, ja, ko, pt, zh }
const SUPPORTED = new Set(LANGUAGES.map(language => language.code))

let current = 'en'
let currentRegion = 'US'

// First supported language in the device's preference list ('es-MX' → 'es'), else English.
export function detectLanguage(locales = []) {
  for (const locale of locales) {
    const code = String(locale || '').toLowerCase().split(/[-_]/)[0]
    if (SUPPORTED.has(code)) return code
  }
  return 'en'
}

export const resolveLanguage = (chosen, locales) => (chosen && SUPPORTED.has(chosen) ? chosen : detectLanguage(locales))
export function setLanguage(code, region) { current = SUPPORTED.has(code) ? code : 'en'; if (region) currentRegion = region }
export const getLanguage = () => current
export const languageName = code => LANGUAGES.find(language => language.code === code)?.name || code

export function t(text, vars) {
  const dictionary = DICTIONARIES[current]
  let out = (dictionary && dictionary[text]) || text
  if (vars) out = out.replace(/\{(\w+)\}/g, (match, key) => (vars[key] ?? match))
  return out
}

// TMDB locale for titles and overviews, matched to the user's region where it makes sense.
export function tmdbLocale(region = currentRegion) {
  const byRegion = { es: { ES: 'es-ES' }, pt: { PT: 'pt-PT' }, fr: { CA: 'fr-CA' }, zh: { TW: 'zh-TW', HK: 'zh-HK' } }
  const fallback = { en: 'en-US', es: 'es-MX', pt: 'pt-BR', fr: 'fr-FR', de: 'de-DE', it: 'it-IT', ja: 'ja-JP', zh: 'zh-CN', ko: 'ko-KR' }
  return byRegion[current]?.[region] || fallback[current] || 'en-US'
}
