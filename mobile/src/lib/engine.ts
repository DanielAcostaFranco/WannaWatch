/* App state for the Expo app. Reuses the web app's pure logic from ../src so both apps rank,
   store and sync movies the same way. Screens subscribe with useEngine(). */
import Constants from 'expo-constants';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { kv } from './storage';

// Shared web modules (plain JS).
import { CALIBRATION_TARGET, MOODS } from '../../../src/constants.js';
import { emptyModel } from '../../../src/model.js';
import { availability, defaultTonightOptions, diverseRank, isExcluded, learnedFocus, moodFit, movieKey, needsRatingCheck, pickTonight, ratingSummary, serviceName, tasteScore, tasteSummary, tonightPicks } from '../../../src/recommendations.js';
import {
  applySwipe, clearSeen, defaultState, genreState, libraryEntry, loadState, persist, seenEntries,
  setGenreState, setRating, setSeen, setStorage, setWatchlist, togglePref, toggleService, watchlistEntries,
} from '../../../src/store.js';
import {
  discoverPage, discoveryLanes, movieDetails, searchMovies, searchPeople,
  moodCandidates, setApiBase, snapshot, trending, verifyRatings, watchProviders,
} from '../../../src/tmdb.js';

export type Movie = any;
export type Action = 'want' | 'pass' | 'seen-like' | 'seen-dislike';

// ---------------------------------------------------------------- setup

// Where the /api/tmdb proxy lives. By default, the Expo dev server itself serves it (see metro.config.js),
// so the app uses whatever address it was opened from: local network or `--tunnel`. Set
// EXPO_PUBLIC_API_URL (e.g. your Vercel URL) to use a deployed proxy instead.
export function resolveApiBase(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured;
  if (Platform.OS === 'web' && typeof window !== 'undefined') return window.location.origin;
  const hostUri = Constants.expoConfig?.hostUri || '';
  if (!hostUri) return 'http://localhost:8081';
  // A local IP (same Wi-Fi) is plain http; a --tunnel address (…on.expo.app) is https.
  const local = /^(localhost|(\d{1,3}\.){3}\d{1,3})(:\d+)?$/.test(hostUri);
  return `${local ? 'http' : 'https'}://${hostUri}`;
}
export const apiBase = resolveApiBase();
setApiBase(apiBase);
setStorage(kv);

let state: any = loadState();
const known = new Map<string, Movie>();
const catalogKeys = new Set<string>();
const feed: any = { lanes: discoveryLanes(state.prefs, learnedFocus(state)), pages: {}, done: new Set(), loading: false, error: '', queue: [], idleSince: 0 };
const detailRequests = new Map<string, Promise<Movie>>();
let undoStack: { state: any; label: string; movie: Movie }[] = [];
let version = 0;
const listeners = new Set<() => void>();

const save = () => persist(state);
function emit() { version++; listeners.forEach(listener => listener()); }

export function useEngine() {
  const getVersion = () => version;
  useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, getVersion, getVersion);
  return state;
}
export const getState = () => state;
export const canUndo = () => undoStack.length > 0;

function remember(movie: Movie): Movie {
  const key = movieKey(movie);
  const existing = known.get(key);
  if (!existing || (!existing.details && movie.details) || (movie.details && existing.details?.region !== movie.details.region)) known.set(key, existing ? { ...existing, ...movie } : movie);
  return known.get(key);
}
export const findMovie = (id: number): Movie | null => known.get(`tmdb:${id}`) || state.library[`tmdb:${id}`]?.movie || null;

// ---------------------------------------------------------------- deck

function rankQueue() {
  const currentId = state.current?.id;
  const candidates: Movie[] = [];
  for (const key of catalogKeys) {
    const movie = known.get(key);
    if (movie && movie.id !== currentId && !isExcluded(movie, state)) candidates.push(movie);
  }
  feed.queue = diverseRank(candidates, (movie: Movie) => tasteScore(movie, state), state.recentGenres, 12);
}

export function deck() {
  const prefs = state.prefs;
  const fresh = (movie: Movie) => known.get(movieKey(movie)) || movie;
  let current = state.current && !isExcluded(fresh(state.current), state) ? fresh(state.current) : null;
  let waiting = false;
  if (current && needsRatingCheck(current, prefs)) {
    // Don't show a card until its real US rating has been checked against the filter.
    const pending = current;
    setTimeout(() => { ensureDetails(pending).then(() => emit()).catch(() => { state.current = null; emit(); }); }, 0);
    current = null;
    waiting = true;
  } else if (!current) {
    feed.queue = feed.queue.filter((movie: Movie) => !isExcluded(fresh(movie), state));
    if (!feed.queue.length) rankQueue();
    const index = feed.queue.findIndex((movie: Movie) => !needsRatingCheck(fresh(movie), prefs));
    if (index >= 0) {
      current = fresh(feed.queue.splice(index, 1)[0]);
      state.current = snapshot(current);
      save();
    } else if (feed.queue.length) {
      waiting = true;
      setTimeout(hydrateQueue, 0);
    }
  }
  feed.queue = feed.queue.filter((movie: Movie) => !isExcluded(fresh(movie), state) && movie.id !== current?.id);
  const lanesLeft = feed.lanes.some((lane: any) => !feed.done.has(lane.id));
  if (feed.queue.length < 6 && !feed.loading && !feed.error && lanesLeft && Date.now() - feed.idleSince > 5000) setTimeout(fetchMore, 0);
  const next = waiting ? null : feed.queue.map(fresh).find((movie: Movie) => !needsRatingCheck(movie, prefs)) || null;
  return {
    current: current as Movie | null,
    next: next as Movie | null,
    loading: waiting || feed.loading || (!current && lanesLeft && !feed.error),
    error: feed.error as string,
  };
}

function resetFeed(clearCatalog = false) {
  feed.lanes = discoveryLanes(state.prefs, learnedFocus(state));
  feed.pages = {};
  feed.done = new Set();
  feed.error = '';
  feed.idleSince = 0;
  if (clearCatalog) { catalogKeys.clear(); feed.queue = []; state.current = null; }
  rankQueue();
}

export async function fetchMore(attempt = 0): Promise<void> {
  if (feed.loading) return;
  const lanes = feed.lanes.filter((lane: any) => !feed.done.has(lane.id));
  if (!lanes.length) return;
  feed.loading = true;
  feed.error = '';
  emit();
  let added = 0;
  let failures = 0;
  let lastError = '';
  await Promise.all(lanes.map(async (lane: any) => {
    const page = feed.pages[lane.id] || 1;
    feed.pages[lane.id] = page + 1;
    try {
      const { movies, totalPages } = await discoverPage(lane, page);
      if (page >= Math.min(totalPages, 40)) feed.done.add(lane.id);
      for (const movie of movies) {
        const stored = remember(movie);
        const key = movieKey(stored);
        if (!catalogKeys.has(key)) { catalogKeys.add(key); if (!isExcluded(stored, state)) added++; }
      }
    } catch (error: any) {
      failures++;
      lastError = error?.status === 503 ? 'The movie catalog isn’t configured on the server (missing TMDB token).' : `Can’t reach the movie server at ${apiBase}. ${error?.message || ''}`.trim();
      feed.pages[lane.id] = page;
    }
  }));
  feed.loading = false;
  if (failures === lanes.length) feed.error = lastError || 'Couldn’t load movies.';
  rankQueue();
  if (!feed.error && feed.queue.length < 6 && attempt < 4 && feed.lanes.some((lane: any) => !feed.done.has(lane.id))) return fetchMore(attempt + 1);
  feed.idleSince = added ? 0 : Date.now();
  emit();
  hydrateQueue();
}

// Re-derive lanes from what the model has learned since; existing lanes keep their paging.
function refreshLanes() {
  const next = discoveryLanes(state.prefs, learnedFocus(state));
  const added = next.some((lane: any) => !feed.lanes.some((old: any) => old.id === lane.id));
  feed.lanes = next;
  if (added) { feed.idleSince = 0; feed.error = ''; }
  return added;
}

// Load cast/crew for the next few cards so ranking can use learned actors and directors.
let hydratingQueue = false;
async function hydrateQueue() {
  if (hydratingQueue) return;
  // With a rating filter on, check more cards at once: some will turn out to be rated too high.
  const pending = feed.queue.slice(0, state.prefs.maxRating ? 10 : 6).filter((movie: Movie) => known.get(movieKey(movie))?.details?.region !== state.prefs.region);
  if (!pending.length) return;
  hydratingQueue = true;
  await Promise.all(pending.map((movie: Movie) => ensureDetails(movie).catch(() => null)));
  hydratingQueue = false;
  rankQueue();
  emit();
}

export function retryCatalog() {
  feed.error = '';
  if (feed.lanes.every((lane: any) => feed.done.has(lane.id))) { feed.pages = {}; feed.done = new Set(); }
  fetchMore();
}

export function ensureDetails(movie: Movie): Promise<Movie> {
  const region = state.prefs.region;
  const key = movieKey(movie);
  const cached = known.get(key);
  if (cached?.details?.region === region) return Promise.resolve(cached);
  const requestKey = `${key}:${region}`;
  if (!detailRequests.has(requestKey)) {
    detailRequests.set(requestKey, movieDetails(movie, region).then((full: Movie) => {
      const stored = remember({ ...(cached || movie), ...full });
      const entry = state.library[key];
      if (entry) { entry.movie = { ...entry.movie, ...snapshot(stored) }; save(); }
      emit();
      return stored;
    }).finally(() => detailRequests.delete(requestKey)));
  }
  return detailRequests.get(requestKey)!;
}

// ---------------------------------------------------------------- mutations

function pushUndo(label: string, movie: Movie) {
  undoStack.push({ state: JSON.parse(JSON.stringify(state)), label, movie });
  if (undoStack.length > 10) undoStack.shift();
}

export function swipe(action: Action) {
  const movie = known.get(movieKey(state.current)) || state.current;
  if (!movie) return;
  pushUndo(action, movie);
  applySwipe(state, movie, action);
  if (state.onboarded) state.tips.swipes++;
  state.current = null;
  if (!state.onboarded) {
    state.calibrated++;
    if (state.calibrated >= CALIBRATION_TARGET) finishOnboarding();
  }
  save();
  // Every few swipes, let what the model learned open new discovery lanes.
  if (state.decided.length % 8 === 0 && refreshLanes()) fetchMore();
  hydrateQueue();
  emit();
}

export function undo(): string | null {
  const last = undoStack.pop();
  if (!last) return null;
  state = last.state;
  save();
  feed.queue = [];
  rankQueue();
  emit();
  return last.label;
}

function change(label: string, movie: Movie, mutate: () => unknown) {
  pushUndo(label, movie);
  if (!mutate()) { undoStack.pop(); return; }
  save();
  rankQueue();
  emit();
}

export const toggleWatchlist = (movie: Movie) => {
  const on = libraryEntry(state, movie)?.status !== 'watchlist';
  change('watchlist', movie, () => setWatchlist(state, movie, on));
  return on;
};
export const markSeen = (movie: Movie, reaction: 'seen-like' | 'seen-dislike') => change('reaction', movie, () => setSeen(state, movie, reaction));
export const rate = (movie: Movie, value: number) => change('rating', movie, () => setRating(state, movie, value));
export const unmarkSeen = (movie: Movie) => change('seen', movie, () => clearSeen(state, movie));
export const entryFor = (movie: Movie) => libraryEntry(state, movie);
export const watchlist = () => watchlistEntries(state);
export const watched = () => seenEntries(state);

export function finishOnboarding() {
  state.onboarded = true;
  state.onboardingStep = 'done';
  state.tutorialSeen = true;
  save();
  emit();
}

export function setOnboardingStep(step: string) {
  state.onboardingStep = step;
  if (step === 'calibrate') { resetFeed(); feed.queue = []; state.current = null; }
  save();
  emit();
}

// Favorite on/off. A genre is a favorite, hidden, or neither.
export function toggleGenre(genre: string) {
  const ok = setGenreState(state, genre, genreState(state, genre) === 'favorite' ? null : 'favorite');
  const only = state.prefs.genreMode === 'only';
  prefsChanged(only);
  if (only) fetchMore();
  return ok;
}

export function toggleHiddenGenre(genre: string) {
  const ok = setGenreState(state, genre, genreState(state, genre) === 'hidden' ? null : 'hidden');
  prefsChanged(true);
  fetchMore();
  return ok;
}

export function setGenreMode(mode: 'prefer' | 'only') {
  if (state.prefs.genreMode === mode) return;
  state.prefs.genreMode = mode;
  prefsChanged(true);
  fetchMore();
}

export function setRatingMode(mode: 'max' | 'only') {
  if (state.prefs.ratingMode === mode) return;
  state.prefs.ratingMode = mode;
  if (state.prefs.maxRating) { prefsChanged(true); fetchMore(); } else { save(); emit(); }
}

export const genreStatus = (genre: string) => genreState(state, genre) as 'favorite' | 'hidden' | null;
export const ratingLabel = () => ratingSummary(state.prefs) as string;
export const learnedSummary = () => tasteSummary(state) as { likes: string[]; dislikes: string[]; signals: number };

export function togglePerson(person: { id: number; name: string; role: string }) {
  const ok = togglePref(state, 'people', person, (a: any, b: any) => a.id === b.id);
  prefsChanged();
  return ok;
}

export function setRegion(region: string) {
  state.prefs.region = region;
  prefsChanged();
}

export function setMaxRating(value: string | null) {
  if (value === state.prefs.maxRating) return;
  state.prefs.maxRating = value;
  prefsChanged(true);
  fetchMore();
}

function prefsChanged(clearCatalog = false) {
  save();
  resetFeed(clearCatalog);
  emit();
}

export function resetTaste() {
  state.genreWeights = {};
  state.model = emptyModel();
  state.decided = Object.keys(state.library);
  state.recentGenres = [];
  state.tonightHistory = [];
  state.seed = Math.random();
  state.current = null;
  undoStack = [];
  save();
  resetFeed();
  emit();
}

export function eraseAll() {
  kv.removeItem('wannawatch-v2');
  state = defaultState();
  undoStack = [];
  resetFeed(true);
  save();
  emit();
}

// ---------------------------------------------------------------- search, tonight

export async function search(query: string): Promise<Movie[]> {
  const results = (await searchMovies(query)).slice(0, 25).map(remember);
  return verifyRatings(results, state.prefs, (movie: Movie) => known.get(movieKey(movie))?.details?.certification);
}

export async function loadTrending(): Promise<Movie[]> {
  return verifyRatings((await trending(state.prefs)).map(remember), state.prefs, (movie: Movie) => known.get(movieKey(movie))?.details?.certification);
}

export const findPeople = (query: string) => searchPeople(query);

export async function tonightPick(excludeId?: number): Promise<Movie | null> {
  if (catalogKeys.size < 30) await fetchMore();
  const exclude = new Set([state.current?.id, excludeId]);
  const candidates = [...catalogKeys].map(key => known.get(key))
    .filter(movie => movie && !exclude.has(movie.id) && !isExcluded(movie, state) && !state.tonightHistory.includes(movieKey(movie)));
  const shortlist = diverseRank(candidates, (movie: Movie) => tasteScore(movie, state), [], 6);
  const detailed = await Promise.all(shortlist.map((movie: Movie) => ensureDetails(movie).catch(() => movie)));
  const pick = pickTonight(detailed, state);
  if (pick) { state.tonightHistory.push(movieKey(pick)); save(); }
  return pick;
}

// Start loading as soon as the app opens.
fetchMore();

// ---------------------------------------------------------------- tonight

export type TonightOptions = { mood: string | null; maxMinutes: number | null; company: string | null };
export type TonightPick = { movie: Movie; where: { mine: any; free: any }; reasons: string[] };

export const initialTonightOptions = (): TonightOptions => defaultTonightOptions(new Date(), state.tonightOptions);

export function rememberTonightOptions(options: TonightOptions) {
  state.tonightOptions = { mood: options.mood, company: options.company };
  save();
}

// Three picks you can start right now. Loads details for the most promising candidates first.
export async function computeTonight(options: TonightOptions): Promise<TonightPick[]> {
  if (catalogKeys.size < 30) await fetchMore();
  let pool = [...catalogKeys].map(key => known.get(key)).filter(Boolean);
  if (options.mood) pool = pool.concat((await moodCandidates(state.prefs, (MOODS as any)[options.mood].genres)).map(remember));
  const unique = [...new Map(pool.map((movie: Movie) => [movie.id, known.get(movieKey(movie)) || movie])).values()]
    .filter((movie: Movie) => movie.id !== state.current?.id && !isExcluded(movie, state) && !state.tonightHistory.includes(movieKey(movie)));
  const shortlist = unique.map((movie: Movie) => ({ movie, score: tasteScore(movie, state) + moodFit(movie, options.mood) * 12 }))
    .sort((a, b) => b.score - a.score).slice(0, 14).map(item => item.movie);
  const detailed = await Promise.all(shortlist.map((movie: Movie) => ensureDetails(movie).catch(() => null)));
  return tonightPicks(detailed.filter(Boolean), state, options);
}

// "Show 3 more": the current picks won't come back.
export function skipTonightPicks(picks: TonightPick[]) {
  for (const pick of picks) if (!state.tonightHistory.includes(movieKey(pick.movie))) state.tonightHistory.push(movieKey(pick.movie));
  save();
}

// ---------------------------------------------------------------- my services

export type Provider = { id: number; name: string; logo: string };
let providerCache: { region: string; items: Provider[] } | null = null;

export async function loadProviders(): Promise<Provider[]> {
  const region = state.prefs.region;
  const cached = providerCache;
  if (cached && cached.region === region) return cached.items;
  const items = await watchProviders(region);
  providerCache = { region, items };
  return items;
}

export function toggleMyService(provider: Provider) {
  toggleService(state, provider);
  prefsChanged(state.prefs.servicesOnly);
  if (state.prefs.servicesOnly) fetchMore();
}

export function setServiceOption(key: 'includeFree' | 'servicesOnly', on: boolean) {
  state.prefs[key] = on;
  prefsChanged(true);
  fetchMore();
}

export const whereToWatchFor = (movie: Movie) => availability(movie, state.prefs) as { mine: any; free: any };
export const shortServiceName = (name: string) => serviceName(name) as string;
