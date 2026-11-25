// Where Supabase keeps the sign-in session on the phone (see session-storage.web.ts for the browser preview).
import Storage from 'expo-sqlite/kv-store';

export const sessionStorage = Storage;
