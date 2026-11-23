import { createClient } from '@supabase/supabase-js'
import { movieKey } from './recommendations.js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const isSupabaseConfigured = Boolean(url && anonKey && !url.includes('your-project'))
export const supabase = isSupabaseConfigured
  ? createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null

let user = null
const warn = (label, error) => { if (error) console.warn(`[sync] ${label}:`, error.message || error) }

export const currentUser = () => user

export function watchAuth(onChange) {
  if (!supabase) return
  supabase.auth.getSession().then(({ data }) => { user = data.session?.user || null; onChange(user, 'INITIAL') })
  supabase.auth.onAuthStateChange((event, session) => {
    const next = session?.user || null
    if (next?.id === user?.id && event !== 'SIGNED_IN') return
    user = next
    onChange(user, event)
  })
}

export async function signInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } })
  if (error) throw error
}

export async function signInWithEmail(email) {
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } })
  if (error) throw error
}

export async function signOut() {
  await supabase?.auth.signOut()
  user = null
}

const movieRow = movie => ({
  tmdb_id: movie.id,
  title: movie.title || 'Untitled',
  overview: movie.overview || '',
  poster_path: movie.poster || null,
  release_date: /^\d{4}-\d{2}-\d{2}$/.test(movie.releaseDate || '') ? movie.releaseDate : null,
  vote_average: Number(movie.voteAverage) || null,
  genres: movie.genres || [],
  updated_at: new Date().toISOString(),
})

const interactionAction = entry => {
  if (entry.status === 'watchlist') return 'watchlist'
  if (entry.reaction === 'seen-like' || entry.rating >= 4) return 'loved'
  if (entry.reaction === 'seen-dislike' || (entry.rating && entry.rating <= 2)) return 'hated'
  return 'seen'
}

async function upsertMovies(movies) {
  const rows = movies.filter(movie => movie?.id && movie.title).map(movieRow)
  if (!rows.length) return true
  const { error } = await supabase.from('movies').upsert(rows, { onConflict: 'tmdb_id' })
  warn('movies', error)
  return !error
}

// Pushes one local change. Fire-and-forget: failures are logged, local state stays the source of truth.
export async function pushChange(change, state) {
  if (!supabase || !user || !change?.movie?.id) return
  const movie = change.movie
  const id = movie.id
  try {
    if (change.type === 'pass') {
      if (!(await upsertMovies([movie]))) return
      warn('interaction', (await supabase.from('user_interactions').upsert({ user_id: user.id, movie_id: id, action: 'passed', rating: null }, { onConflict: 'user_id,movie_id' })).error)
      return
    }
    const entry = state.library[movieKey(movie)]
    if (!entry) {
      await Promise.all([
        supabase.from('watchlist').delete().eq('user_id', user.id).eq('movie_id', id),
        supabase.from('user_interactions').delete().eq('user_id', user.id).eq('movie_id', id),
      ])
      return
    }
    if (!(await upsertMovies([entry.movie]))) return
    if (entry.status === 'watchlist') warn('watchlist', (await supabase.from('watchlist').upsert({ user_id: user.id, movie_id: id }, { onConflict: 'user_id,movie_id' })).error)
    else warn('watchlist', (await supabase.from('watchlist').delete().eq('user_id', user.id).eq('movie_id', id)).error)
    warn('interaction', (await supabase.from('user_interactions').upsert({ user_id: user.id, movie_id: id, action: interactionAction(entry), rating: entry.rating || null }, { onConflict: 'user_id,movie_id' })).error)
  } catch (error) { warn('push', error) }
}

export async function pushProfile(state) {
  if (!supabase || !user) return
  const { error } = await supabase.from('profiles').upsert({
    user_id: user.id,
    region: state.prefs.region,
    onboarding_completed: state.onboarded,
    preferences: state.prefs,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' })
  warn('profile', error)
}

// Two-way merge on sign-in: remote watchlist/ratings are added locally, local ones are uploaded.
export async function fullSync(state) {
  if (!supabase || !user) return false
  const [profile, watchlist, interactions] = await Promise.all([
    supabase.from('profiles').select('preferences, onboarding_completed').eq('user_id', user.id).maybeSingle(),
    supabase.from('watchlist').select('movie_id, created_at, movies(*)').eq('user_id', user.id),
    supabase.from('user_interactions').select('movie_id, action, rating, created_at, movies(*)').eq('user_id', user.id),
  ])
  warn('pull profile', profile.error); warn('pull watchlist', watchlist.error); warn('pull interactions', interactions.error)

  const remotePrefs = profile.data?.preferences
  const localEmpty = !state.prefs.genres.length && !state.prefs.people.length && !state.prefs.countries.length
  if (remotePrefs && Array.isArray(remotePrefs.people) && localEmpty) state.prefs = { ...state.prefs, ...remotePrefs }
  if (profile.data?.onboarding_completed) { state.onboarded = true; state.onboardingStep = 'done' }

  const fromRow = row => ({
    id: row.tmdb_id, title: row.title, overview: row.overview || '', poster: (row.poster_path || '').replace(/^https:\/\/image\.tmdb\.org\/t\/p\/\w+/, ''),
    releaseDate: row.release_date || '', year: (row.release_date || '').slice(0, 4), voteAverage: Number(row.vote_average) || 0,
    genres: Array.isArray(row.genres) ? row.genres : [],
  })
  let changed = false
  for (const row of interactions.data || []) {
    const key = `tmdb:${row.movie_id}`
    if (!state.decided.includes(key)) { state.decided.push(key); changed = true }
    if (row.action === 'passed' || row.action === 'unknown' || state.library[key] || !row.movies) continue
    if (['loved', 'hated', 'seen'].includes(row.action) || row.rating) {
      state.library[key] = { movie: fromRow(row.movies), status: 'seen', reaction: row.action === 'loved' ? 'seen-like' : row.action === 'hated' ? 'seen-dislike' : null, rating: row.rating || null, addedAt: Date.parse(row.created_at) || Date.now(), updatedAt: Date.parse(row.created_at) || Date.now() }
      changed = true
    }
  }
  for (const row of watchlist.data || []) {
    const key = `tmdb:${row.movie_id}`
    if (!row.movies) continue
    const entry = state.library[key]
    if (entry?.status === 'watchlist') continue
    if (entry) entry.status = 'watchlist'
    else state.library[key] = { movie: fromRow(row.movies), status: 'watchlist', reaction: 'want', rating: null, addedAt: Date.parse(row.created_at) || Date.now(), updatedAt: Date.parse(row.created_at) || Date.now() }
    if (!state.decided.includes(key)) state.decided.push(key)
    changed = true
  }

  // Upload everything local the server doesn't have yet.
  const remoteWatchlist = new Set((watchlist.data || []).map(row => row.movie_id))
  const remoteInteractions = new Set((interactions.data || []).map(row => row.movie_id))
  const pending = Object.values(state.library).filter(entry => entry.movie?.title && (!remoteInteractions.has(entry.movie.id) || (entry.status === 'watchlist' && !remoteWatchlist.has(entry.movie.id))))
  if (pending.length && await upsertMovies(pending.map(entry => entry.movie))) {
    const watch = pending.filter(entry => entry.status === 'watchlist').map(entry => ({ user_id: user.id, movie_id: entry.movie.id }))
    if (watch.length) warn('push watchlist', (await supabase.from('watchlist').upsert(watch, { onConflict: 'user_id,movie_id' })).error)
    const rows = pending.map(entry => ({ user_id: user.id, movie_id: entry.movie.id, action: interactionAction(entry), rating: entry.rating || null }))
    warn('push interactions', (await supabase.from('user_interactions').upsert(rows, { onConflict: 'user_id,movie_id' })).error)
  }
  await pushProfile(state)
  return changed
}
