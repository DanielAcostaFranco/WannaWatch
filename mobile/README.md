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
| `src/app/(tabs)/` | Discover (onboarding and swipe deck), Search, Watchlist, Profile |
| `src/app/movie/[id].tsx` | Movie details sheet: trailer, where to watch, rating, cast |
| `src/app/genres.tsx`, `people.tsx`, `region.tsx` | Settings sheets |
| `src/components/swipe-deck.tsx` | Four-way swipe with the ghost preview, stamp and haptics |
| `src/lib/engine.ts` | App state on top of the shared web logic |
| `src/lib/ui.tsx` | iOS colors (light and dark) and list, row and button components |

Screens that read engine state start with `'use no memo'`. The React Compiler would otherwise cache calls like `deck()` and the deck wouldn't advance.
