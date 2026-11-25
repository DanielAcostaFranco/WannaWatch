import { t } from './i18n.js'

export const GENRES = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary',
  18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music',
  9648: 'Mystery', 10749: 'Romance', 878: 'Sci-Fi', 53: 'Thriller', 10752: 'War', 37: 'Western',
}
export const GENRE_IDS = Object.fromEntries(Object.entries(GENRES).map(([id, name]) => [name, Number(id)]))

export const REGIONS = {
  US: 'United States', CA: 'Canada', MX: 'Mexico', GB: 'United Kingdom', IE: 'Ireland', ES: 'Spain',
  FR: 'France', DE: 'Germany', IT: 'Italy', BR: 'Brazil', AR: 'Argentina', CO: 'Colombia',
  AU: 'Australia', IN: 'India', JP: 'Japan', KR: 'South Korea',
}

// US certifications in ascending order; TMDB filters with certification.lte.
export const RATING_LEVELS = ['G', 'PG', 'PG-13', 'R', 'NC-17']

export const MAX_RATINGS = [
  { value: null, label: 'Any rating', detail: 'Show everything' },
  { value: 'G', label: 'G', detail: 'General audiences' },
  { value: 'PG', label: 'PG', detail: 'Parental guidance suggested' },
  { value: 'PG-13', label: 'PG-13', detail: 'Parents strongly cautioned' },
  { value: 'R', label: 'R', detail: 'Restricted' },
  { value: 'NC-17', label: 'NC-17', detail: 'Adults only' },
]

export const LIMITS = { genres: 6, excludedGenres: 12, people: 12 }

export const ACTIONS = {
  pass: { label: 'Pass', detail: 'Not interested', icon: 'xmark', tone: 'pass' },
  want: { label: 'Watchlist', detail: 'Want to see it', icon: 'bookmarkFill', tone: 'want' },
  'seen-like': { label: 'Loved It', detail: 'Seen & liked', icon: 'heartFill', tone: 'like' },
  'seen-dislike': { label: 'Not for Me', detail: 'Seen & disliked', icon: 'thumbsDown', tone: 'dislike' },
}

export const CALIBRATION_TARGET = 6

// Tonight's optional "refine" chips. Moods map to genres the picks should lean toward.
export const MOODS = {
  // avoid: genres that break the mood (an animated war film is not an "easy watch").
  laugh: { label: 'Laugh', genres: ['Comedy', 'Animation', 'Family'], avoid: ['Horror', 'War', 'Thriller'] },
  feel: { label: 'Feel Something', genres: ['Drama', 'Romance', 'Music'], avoid: ['Horror'] },
  thrill: { label: 'Thrills', genres: ['Action', 'Thriller', 'Adventure', 'Crime', 'Sci-Fi'], avoid: ['Romance', 'Family', 'Music'] },
  easy: { label: 'Easy Watch', genres: ['Comedy', 'Romance', 'Family', 'Animation', 'Music'], avoid: ['War', 'Horror', 'Thriller', 'Crime', 'History'] },
  think: { label: 'Think', genres: ['Mystery', 'Sci-Fi', 'Documentary', 'History', 'Drama'], avoid: ['Family', 'Animation'] },
  scare: { label: 'Scare Me', genres: ['Horror', 'Thriller'], avoid: ['Family', 'Animation', 'Romance'] },
}
// Tonight's length slider, in minutes. The far right (LENGTH_ANY) means any length.
export const TONIGHT_LENGTH = { min: 80, max: 180, step: 5 }
export const LENGTH_ANY = 185
export const formatLength = minutes => (minutes == null || minutes >= LENGTH_ANY ? t('Any length') : t('Up to {time}', { time: `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ''}` }))
export const TONIGHT_COMPANY = {
  solo: { label: 'Just me' },
  couple: { label: 'Date night' },
  family: { label: 'Family' },
}

// One-time, TipKit-style hints. Discover tips appear in order, each after `after` swipes
// since the previous tip was dismissed; `anchor` points the popover arrow at a header button.
export const DISCOVER_TIPS = [
  { id: 'tap-card', after: 0, glyph: 'info', title: 'See more', body: 'Tap a card for the trailer, cast and where to stream it.' },
  { id: 'undo', after: 2, anchor: 'undo', glyph: 'undo', title: 'Swiped by mistake?', body: 'Tap Undo to bring the last movie back.' },
  { id: 'tonight', after: 3, anchor: 'tonight', glyph: 'wand', title: 'Can’t decide?', body: 'Tap Tonight and we’ll pick one movie you can stream right now.' },
]

export const TIPS = {
  search: { id: 'search', glyph: 'search', title: 'Find any movie', body: 'Search by title or browse what’s trending this week. Tap a movie to save or rate it.' },
  library: { id: 'library', glyph: 'bookmark', title: 'Your watchlist', body: 'Movies you swipe right on land in To Watch. Movies you’ve seen or rated go to Watched.' },
  profile: { id: 'profile', glyph: 'sparkles', title: 'Tune your feed', body: 'Pick favorite genres and people, set your streaming region, or hide R-rated movies.' },
  sheet: { id: 'rate', glyph: 'star', title: 'Seen it already?', body: 'Mark it or rate it. Every rating makes your recommendations smarter.' },
}
