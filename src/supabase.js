import { createClient } from '@supabase/supabase-js'
import { setSyncClient, setSyncUser } from './sync.js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const isSupabaseConfigured = Boolean(url && anonKey && !url.includes('your-project'))
export const supabase = isSupabaseConfigured
  ? createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null

let user = null
setSyncClient(supabase)

export const currentUser = () => user

export function watchAuth(onChange) {
  if (!supabase) return
  supabase.auth.getSession().then(({ data }) => { user = data.session?.user || null; setSyncUser(user); onChange(user, 'INITIAL') })
  supabase.auth.onAuthStateChange((event, session) => {
    const next = session?.user || null
    if (next?.id === user?.id && event !== 'SIGNED_IN') return
    user = next
    setSyncUser(user)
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
  setSyncUser(null)
}


export { fullSync, pushChange, pushProfile } from './sync.js'
