export const GENRES = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary',
  18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music',
  9648: 'Mystery', 10749: 'Romance', 878: 'Sci-Fi', 53: 'Thriller', 10752: 'War', 37: 'Western',
}
export const GENRE_IDS = Object.fromEntries(Object.entries(GENRES).map(([id, name]) => [name, Number(id)]))

export const COUNTRIES = {
  US: 'United States', GB: 'United Kingdom', FR: 'France', KR: 'South Korea', JP: 'Japan', MX: 'Mexico',
  ES: 'Spain', IT: 'Italy', DE: 'Germany', IN: 'India', CA: 'Canada', BR: 'Brazil', AR: 'Argentina',
  SE: 'Sweden', DK: 'Denmark', IE: 'Ireland', AU: 'Australia', CN: 'China', HK: 'Hong Kong', NG: 'Nigeria',
}

export const REGIONS = {
  US: 'United States', CA: 'Canada', MX: 'Mexico', GB: 'United Kingdom', IE: 'Ireland', ES: 'Spain',
  FR: 'France', DE: 'Germany', IT: 'Italy', BR: 'Brazil', AR: 'Argentina', CO: 'Colombia',
  AU: 'Australia', IN: 'India', JP: 'Japan', KR: 'South Korea',
}

// US certifications in ascending order; TMDB filters with certification.lte.
export const MAX_RATINGS = [
  { value: null, label: 'Any rating', detail: 'Show everything' },
  { value: 'G', label: 'G', detail: 'General audiences' },
  { value: 'PG', label: 'PG', detail: 'Parental guidance suggested' },
  { value: 'PG-13', label: 'PG-13', detail: 'Parents strongly cautioned' },
  { value: 'R', label: 'R', detail: 'Restricted' },
]

export const LIMITS = { genres: 6, countries: 5, people: 12 }

export const ACTIONS = {
  pass: { label: 'Pass', detail: 'Not interested', icon: 'xmark', tone: 'pass' },
  want: { label: 'Watchlist', detail: 'Want to see it', icon: 'bookmarkFill', tone: 'want' },
  'seen-like': { label: 'Loved It', detail: 'Seen it, liked it', icon: 'heartFill', tone: 'like' },
  'seen-dislike': { label: 'Not for Me', detail: 'Seen it, didn’t like it', icon: 'thumbsDown', tone: 'dislike' },
}

export const CALIBRATION_TARGET = 10
