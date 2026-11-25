# WannaWatch for iPhone (Expo)

The native app version of WannaWatch, built with Expo Router. It shares the web app's logic from `../src` (recommendations, taste model, storage format, TMDB client), so both apps rank and save movies the same way. Data is stored on the phone with `expo-sqlite`'s key-value store.

## Run it on your iPhone with Expo Go

You need the **Expo Go** app from the App Store and `TMDB_READ_ACCESS_TOKEN` in the repo's `.env.local`. The Expo dev server also serves the TMDB proxy (`/api/tmdb`, see `metro.config.js`), so there's only one thing to start.

```bash
npx expo start            # iPhone and Mac on the same Wi-Fi
```

```bash
npx expo start --tunnel   # any network: guest, office or hotel Wi-Fi, or mobile data
```

Scan the QR code with the iPhone Camera and open it in Expo Go. If it stays on "Opening project…", your network probably isolates devices from each other, so use `--tunnel`.

To use your deployed site's proxy instead, create `mobile/.env.local` with `EXPO_PUBLIC_API_URL=https://your-wannawatch.vercel.app`.

## The website (and "Add to Home Screen")

The site at `https://wanna-watch-beta.vercel.app` is this app's web version. Vercel builds it with `npx expo export --platform web` (see `../vercel.json`) and serves it with the TMDB proxy (`../api/tmdb.js`) and the catalog. On an iPhone, open it in Safari and tap Share → Add to Home Screen: it opens full screen with the app's icon. The home-screen settings are in `public/index.html` and `public/manifest.json`.

The Supabase settings in `.env` are public (the publishable key), so they're committed and the site build can read them.

## Install it as a real app (TestFlight)

A TestFlight build doesn't need the Mac or Expo Go: it gets movies and the taste catalog from the deployed site, `https://wanna-watch-beta.vercel.app` (set in `eas.json`, along with the public Supabase settings). So **deploy the site first** whenever the API allowlist (`../api/tmdb.js`) or the catalog (`../public/catalog/`) changes.

You need a paid Apple Developer account and a free Expo account. Then, from `mobile/`:

```bash
npx eas-cli@latest login
```

```bash
npx eas-cli@latest init
```

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

The build runs in Expo's cloud. The first time, it asks you to sign in to Apple and creates the certificates and the App Store Connect app. When it finishes, it uploads the build to TestFlight. After Apple's processing (about 10–30 minutes), add yourself under App Store Connect → TestFlight → Internal Testing and install it with the TestFlight app. Each build gets a new build number automatically.

## Accounts and Watch Together

Sign-in uses a 6-digit email code (it works in Expo Go, no deep links). The app reads `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` (the publishable key) from `mobile/.env.local`. The database rules are in `../supabase/migrations/004_watch_together.sql`.

Two settings live in the Supabase dashboard:

1. **Authentication → Email Templates → Magic Link** must include `{{ .Token }}` so the email contains the code.
2. Supabase's built-in email only reaches your own team's addresses and sends a few emails per hour. Before friends can sign in, add a custom SMTP provider under **Authentication → SMTP Settings**.

Friends join a group by signing in with the email they were invited with. The app opens the share sheet so you can send them a short note, because it doesn't send invite emails itself.

## Languages

The app follows the phone's language, and you can change it in Profile → Language: English, Spanish, Portuguese, French, German, Italian, Japanese, Chinese and Korean. Translations live in `../src/locales/`, keyed by the English text. Any string without a translation shows in English.

## Checks

```bash
npx tsc --noEmit   # types
npx expo lint      # lint
npx expo-doctor    # dependency health
```

`npx expo start --web` gives a quick browser preview (it saves data in `localStorage` instead of SQLite).

## Structure

| Path | Purpose |
| --- | --- |
| `src/app/(tabs)/` | Discover (onboarding and swipe deck), Search, Watchlist, Together, Profile |
| `src/app/signin.tsx`, `new-group.tsx`, `group/[id].tsx` | Email-code sign-in and Watch Together groups |
| `src/app/movie/[id].tsx` | Movie details sheet: trailer, where to watch, rating, cast |
| `src/app/genres.tsx`, `people.tsx`, `region.tsx` | Settings sheets |
| `src/components/swipe-deck.tsx` | Four-way swipe with the ghost preview, stamp and haptics |
| `src/lib/engine.ts` | App state on top of the shared web logic |
| `src/lib/ui.tsx` | iOS colors (light and dark) and list, row and button components |

Screens that read engine state start with `'use no memo'`. The React Compiler would otherwise cache calls like `deck()` and the deck wouldn't advance.
