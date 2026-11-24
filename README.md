# WannaWatch

Swipe to discover movies you'll love, see where to stream them, and keep a watchlist. A mobile-first web app with an iOS-native look (light and dark mode). It can be added to the iPhone home screen and runs full-screen like a native app.

## Run locally

```bash
npm install
cp .env.example .env.local   # then add your TMDB token
npm run dev
```

```bash
npm test        # unit tests (recommendations, storage, TMDB proxy)
npm run build   # production build in dist/
```

## How it works

- **Discover**: a card deck built from several TMDB "lanes" (popular, acclaimed, recent, your genres, your favourite people). Swipe right to add to the watchlist, left to pass, up if you've seen it and loved it, down if you've seen it and didn't. Arrow keys do the same on a computer, and ⌘Z / the undo button reverses the last action.
- **Tonight**: picks one film that fits your taste and is streamable in your region.
- **Movie sheet**: tap a card or any list row for the trailer, where to stream, rent, or buy, cast, a review, and your own rating.
- **Watchlist**: "To Watch" and "Watched" lists that keep full movie data on the device.
- **Profile**: genres, actors and directors, streaming region, and a Hide R-Rated Movies switch (plus a finer maximum US rating). These shape which films the deck fetches.

Personalisation combines your explicit preferences, learned genre weights, and a small online logistic-regression model (`src/model.js`) trained on every swipe and rating. Everything is stored in `localStorage` (`wannawatch-v2`). Data from the earlier prototype (`wannawatch-state`) is migrated automatically on first load.

### Code layout

| Path | Purpose |
| --- | --- |
| `src/main.js` | App controller: state, rendering, gestures, data loading |
| `src/store.js` | Persistent state, migrations, and all library mutations |
| `src/recommendations.js`, `src/model.js` | Ranking, exclusion, Tonight pick, taste model |
| `src/tmdb.js` | TMDB client (via `/api/tmdb`), mapping, provider links |
| `src/supabase.js` | Optional sign-in and sync |
| `src/views/*` | Screens (HTML templates, auto-escaped via `src/lib/html.js`) |
| `api/tmdb.js` | Serverless TMDB proxy (Vercel function, also used by the Vite dev server) |

## TMDB

Set `TMDB_READ_ACCESS_TOKEN` (or `TMDB_API_KEY`) in `.env.local` for development, and in your Vercel project's environment variables for production. The browser only ever calls `/api/tmdb`. The proxy adds the token on the server and only allows the paths and query parameters the app uses. Never give the token a `VITE_` prefix in Vercel. Older `.env.local` files using `VITE_TMDB_READ_ACCESS_TOKEN` still work locally but should be renamed.

The proxy is public. Add rate limiting before opening it to heavy traffic.

## Accounts (optional)

The app works fully without an account. If `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (or `VITE_SUPABASE_PUBLISHABLE_KEY`) are set, Profile shows **Sign In** (Google or an email magic link). Signing in merges the watchlist, ratings, and preferences in both directions.

Apply the migrations in `supabase/migrations/` in order. **`002_sync_fixes.sql` is required**: without it, signed-in users can't write to the `movies` table, and every watchlist sync fails. For Google sign-in, add your site URL (and `http://localhost:5173` for development) to the Supabase Auth redirect URLs.

## Mobile (Expo)

`mobile/` is the native iPhone app. It shares this repo's `src/` logic and uses the same `/api/tmdb` proxy. See [mobile/README.md](mobile/README.md) to run it in Expo Go. In short: `npx expo start` in `mobile/` (add `--tunnel` if your Wi‑Fi isolates devices).
