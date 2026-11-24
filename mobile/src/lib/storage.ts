// On iOS/Android: SQLite-backed key-value store (survives app restarts). See storage.web.ts for the browser.
import Storage from 'expo-sqlite/kv-store';

export const kv = {
  getItem: (key: string) => Storage.getItemSync(key),
  setItem: (key: string, value: string) => Storage.setItemSync(key, value),
  removeItem: (key: string) => { Storage.removeItemSync(key); },
};
