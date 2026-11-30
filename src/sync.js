// Library sync + Watch Together, shared by the web app and the Expo app.
// Each app creates its own Supabase client and hands it over with setSyncClient().
import { movieKey } from './recommendations.js'

let supabase = null
let user = null
export function setSyncClient(client) { supabase = client }
export function setSyncUser(next) { user = next || null }
export const syncUser = () => user
const warn = (label, error) => { if (error) console.warn(`[sync] ${label}:`, error.message || error) }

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
  const localEmpty = !state.prefs.genres.length && !state.prefs.people.length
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

// ---------------------------------------------------------------- Watch Together

const fromMovieRow = row => ({
  id: row.tmdb_id, title: row.title, overview: row.overview || '', poster: (row.poster_path || '').replace(/^https:\/\/image\.tmdb\.org\/t\/p\/\w+/, ''),
  releaseDate: row.release_date || '', year: (row.release_date || '').slice(0, 4), voteAverage: Number(row.vote_average) || 0,
  genres: Array.isArray(row.genres) ? row.genres : [],
})

const normalizeEmail = email => String(email || '').trim().toLowerCase()
export const isEmail = email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email))

// Everything the Together screen needs in one go: my groups with people and their watchlists, plus invites for me.
export async function loadTogether() {
  if (!supabase || !user) return { groups: [], invites: [] }
  const [memberships, invites] = await Promise.all([
    supabase.from('watch_group_members').select('group_id, watch_groups(id, name, created_by, created_at)').eq('user_id', user.id),
    // Invites for me with who sent them (an invitee can't see the group's people yet, so this goes through a function).
    supabase.rpc('my_watch_group_invites'),
  ])
  if (memberships.error) throw memberships.error
  warn('invites', invites.error)
  const groups = await Promise.all((memberships.data || []).filter(row => row.watch_groups).map(async row => {
    const group = row.watch_groups
    const [people, pending] = await Promise.all([
      supabase.rpc('watch_group_people', { target_group: group.id }),
      supabase.from('watch_group_invites').select('id, email').eq('group_id', group.id),
    ])
    warn('people', people.error); warn('pending', pending.error)
    const members = (people.data || []).map(person => ({ id: person.user_id, name: person.display_name || person.email?.split('@')[0] || '?', email: person.email, me: person.user_id === user.id }))
    const others = members.filter(member => !member.me).map(member => member.id)
    let lists = []
    if (others.length) {
      const result = await supabase.from('watchlist').select('user_id, movie_id, created_at, movies(*)').in('user_id', others)
      warn('group watchlists', result.error)
      lists = result.data || []
    }
    return {
      id: group.id, name: group.name, createdBy: group.created_by, mine: group.created_by === user.id,
      members, pending: (pending.data || []).map(invite => ({ id: invite.id, email: invite.email })),
      watchlists: lists.filter(row => row.movies).map(row => ({ userId: row.user_id, movie: fromMovieRow(row.movies), addedAt: Date.parse(row.created_at) || 0 })),
    }
  }))
  return {
    groups: groups.sort((a, b) => a.name.localeCompare(b.name)),
    invites: (invites.data || []).map(invite => ({
      id: invite.invite_id, groupId: invite.group_id, groupName: invite.group_name || '',
      fromName: invite.invited_by_name || invite.invited_by_email?.split('@')[0] || '', fromEmail: invite.invited_by_email || '',
      memberCount: invite.member_count || 0,
    })),
  }
}

export async function createGroup(name) {
  const { data, error } = await supabase.rpc('create_watch_group', { group_name: String(name || '').trim().slice(0, 60) })
  if (error) throw error
  return data
}

export async function inviteToGroup(groupId, email) {
  const clean = normalizeEmail(email)
  if (!isEmail(clean)) throw new Error('invalid-email')
  const { error } = await supabase.from('watch_group_invites').insert({ group_id: groupId, email: clean, invited_by: user.id })
  if (error && error.code !== '23505') throw error // already invited is fine
}

export async function acceptInvite(inviteId) {
  const { error } = await supabase.rpc('accept_watch_group_invite', { invite_id: inviteId })
  if (error) throw error
}

export async function declineInvite(inviteId) {
  const { error } = await supabase.from('watch_group_invites').delete().eq('id', inviteId)
  if (error) throw error
}

export async function cancelInvite(inviteId) { return declineInvite(inviteId) }

export async function leaveGroup(groupId) {
  const { error } = await supabase.from('watch_group_members').delete().eq('group_id', groupId).eq('user_id', user.id)
  if (error) throw error
}

export async function setDisplayName(name) {
  if (!supabase || !user) return
  const { error } = await supabase.from('profiles').update({ display_name: String(name || '').trim().slice(0, 40) || null, updated_at: new Date().toISOString() }).eq('user_id', user.id)
  if (error) throw error
}

export async function myDisplayName() {
  if (!supabase || !user) return ''
  const { data } = await supabase.from('profiles').select('display_name').eq('user_id', user.id).maybeSingle()
  return data?.display_name || ''
}
