/* App state for the Expo app. Reuses the web app's pure logic from ../src so both apps rank,
   store and sync movies the same way. Screens subscribe with useEngine(). */
import Constants from 'expo-constants';
import * as ExpoLinking from 'expo-linking';
import { getLocales } from 'expo-localization';
import { useSyncExternalStore } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { detectLanguage, getLanguage, resolveLanguage, setLanguage, t } from './i18n';
import { readCatalog } from './catalog-file';
import { kv } from './storage';
import { supabase, supabaseConfigured } from './supabase';

// Shared web modules (plain JS).
import { CALIBRATION_TARGET, MOODS } from '../../../src/constants.js';
import { emptyModel } from '../../../src/model.js';
import { catalogReady, ensureTaste, loadCatalog, loadParentsGuide, onboardingChoices, parentsGuide, rankCatalog, refreshReleases, restoreReleases, tonightCandidates } from '../../../src/catalog.js';
import { availability, friendsWhoWant, groupMatches, pickFromWatchlist, rankWatchlist, defaultTonightOptions, diverseRank, isExcluded, learnedFocus, moodFit, movieKey, needsRatingCheck, pickTonight, ratingSummary, serviceName, tasteScore, tasteSummary, tonightPicks } from '../../../src/recommendations.js';
import {
  answerWatchCheck, cacheAvailability, needsAvailability, withAvailability, applySwipe, clearSeen, defaultState, dueWatchCheck, startWatching, genreState, libraryEntry, loadState, persist, seenEntries,
  setGenreState, setRating, setSeen, setStorage, setWatchlist, storage, togglePref, toggleService, watchlistEntries,
} from '../../../src/store.js';
import {
  discoverPage, discoveryLanes, movieDetails, searchMovies, searchPeople,
  moodCandidates, recentReleases, releaseSignals, setApiBase, snapshot, trending, verifyRatings, watchProviders,
} from '../../../src/tmdb.js';
import {
  acceptInvite, cancelInvite, createGroup, declineInvite, fullSync, inviteToGroup, isEmail, leaveGroup, loadTogether,
  myDisplayName, pushChange, pushProfile, setDisplayName, setSyncClient, setSyncUser, syncUser,
} from '../../../src/sync.js';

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
// Interface + movie-data language: the one picked in Profile, else the phone's.
const deviceLocales = () => getLocales().map(locale => locale.languageTag);
export const deviceLanguage = () => detectLanguage(deviceLocales());
setLanguage(resolveLanguage(state.prefs.language, deviceLocales()), state.prefs.region);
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

// Same random draw until the next swipe, so re-ranking after details load doesn't reshuffle the deck.
const swipeRandom = () => { let s = (state.decided.length + 1) * 2654435761 % 4294967296; return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296); };

function rankQueue() {
  if (catalogReady()) {
    // Main path: the whole catalog ranked by this person's taste model (smart exploration + variety).
    const bonus = (movie: Movie) => { const full = known.get(movieKey(movie)); if (!full?.details) return 0; const where = availability(full, state.prefs); return where.mine ? 0.15 : where.free ? 0.08 : 0; };
    feed.queue = rankCatalog(state, { count: 12, excludeIds: [state.current?.id].filter(Boolean), recentIds: state.decided.slice(-20).map((key: string) => Number(key.split(':')[1])), bonus, random: swipeRandom() })
      .map((movie: Movie) => remember(movie));
    return;
  }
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
  if (!catalogReady() && feed.queue.length < 6 && !feed.loading && !feed.error && lanesLeft && Date.now() - feed.idleSince > 5000) setTimeout(fetchMore, 0);
  const next = waiting ? null : feed.queue.map(fresh).find((movie: Movie) => !needsRatingCheck(movie, prefs)) || null;
  return {
    current: current as Movie | null,
    next: next as Movie | null,
    loading: catalogReady() ? waiting : waiting || feed.loading || (!current && lanesLeft && !feed.error),
    error: (catalogReady() ? '' : feed.error) as string,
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
  const swiped = applySwipe(state, movie, action);
  pushChange(swiped, state);
  if (action === 'want') announceMatch(movie);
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
  pushChange({ type: 'restore', movie: last.movie }, state);
  feed.queue = [];
  rankQueue();
  emit();
  return last.label;
}

function change(label: string, movie: Movie, mutate: () => unknown) {
  pushUndo(label, movie);
  const result: any = mutate();
  if (!result) { undoStack.pop(); return; }
  save();
  pushChange(result, state);
  if (result.type === 'watchlist-add') announceMatch(movie);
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
  setLanguage(getLanguage(), region);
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
  pushProfile(state); // keep settings in sync when signed in
  resetFeed(clearCatalog);
  emit();
}

// null = follow the phone's language. Titles and summaries come back from TMDB in the new language.
export function setLanguagePref(code: string | null) {
  if (code === state.prefs.language) return;
  state.prefs.language = code;
  setLanguage(resolveLanguage(code, deviceLocales()), state.prefs.region);
  known.clear();
  providerCache = null;
  resetFeed(true);
  save();
  emit();
  fetchMore();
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
  if (catalogReady()) {
    // Main path: the taste model over the whole catalog (and your watchlist), already filtered by length/mood/company.
    const { movies, scores, watchlist } = tonightCandidates(state, options);
    const detailed = await Promise.all(movies.map((movie: Movie) => ensureDetails(remember(movie)).catch(() => null)));
    return tonightPicks(detailed.filter(Boolean), state, { ...options, scores, watchlist });
  }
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

// ---------------------------------------------------------------- "How was it?"

// Opens a streaming link and remembers it, so a few hours later Discover can ask how the movie was.
export function watchOn(movie: Movie, url: string) {
  if (movie?.id) { startWatching(state, movie); save(); }
  Linking.openURL(url);
}
export type WatchCheck = { key: string; movie: Movie; at: number };
export const watchCheck = (): WatchCheck | null => dueWatchCheck(state);
export function answerCheck(movie: Movie, answer: number | 'not-yet' | 'later') {
  const changed = answerWatchCheck(state, findMovie(movie.id) || movie, answer);
  save();
  if (changed) rankQueue();
  emit();
}
// Coming back to the app (e.g. after the movie) re-checks whether it's time to ask.
AppState.addEventListener('change', status => { if (status === 'active') emit(); });

// ---------------------------------------------------------------- Watchlist: watch now + pick for me

export type RankedWatch = { movie: Movie; where: { mine: any; free: any }; elsewhere: any; tier: number };
const withWhere = (movie: Movie) => withAvailability(state, findMovie(movie.id) || movie);
export const rankedWatchlist = (): RankedWatch[] => rankWatchlist(watchlistEntries(state).map((entry: any) => withWhere(entry.movie)), state);

// Fetches where each watchlist movie streams (cached a day), then re-sorts the list once.
let availabilityLoading = false;
export async function loadWatchlistAvailability() {
  if (availabilityLoading) return;
  const missing = watchlistEntries(state).map((entry: any) => entry.movie).filter((movie: Movie) => needsAvailability(state, findMovie(movie.id) || movie));
  if (!missing.length) return;
  availabilityLoading = true;
  try {
    for (let i = 0; i < missing.length; i += 6) {
      const batch = await Promise.all(missing.slice(i, i + 6).map((movie: Movie) => ensureDetails(movie).catch(() => null)));
      for (const full of batch) if (full) cacheAvailability(state, full);
    }
    save();
  } finally { availabilityLoading = false; }
  emit();
}

// The best watchlist movie to watch right now, skipping ones already offered.
export function pickWatchlistMovie(skipIds: number[] = []): Movie | null {
  const movies = watchlistEntries(state).map((entry: any) => withWhere(entry.movie));
  const pick = pickFromWatchlist(movies, state, skipIds) || pickFromWatchlist(movies, state, skipIds.slice(-1));
  return pick?.movie || null;
}

// ---------------------------------------------------------------- account + Watch Together

export type Account = { email: string; name: string } | null;
export type GroupMember = { id: string; name: string; email: string; me: boolean };
export type Group = { id: string; name: string; mine: boolean; members: GroupMember[]; pending: { id: string; email: string }[]; watchlists: { userId: string; movie: Movie }[] };
export type Match = { key: string; movie: Movie; people: string[]; count: number; total: number; everyone: boolean };
export type Invite = { id: string; groupId: string; groupName: string; fromName: string; fromEmail: string; memberCount: number };

const together = { groups: [] as Group[], invites: [] as Invite[], loading: false, error: '', loaded: false };
let account: Account = null;
let banner: { id: number; title: string; body: string; movieId?: number } | null = null;

export const accountsEnabled = supabaseConfigured;
export const currentAccount = () => account;
export const togetherState = () => together;
export const currentBanner = () => banner;
export function dismissBanner() { banner = null; emit(); }
function showBanner(title: string, body: string, movieId?: number) {
  const id = Date.now();
  banner = { id, title, body, movieId };
  emit();
  setTimeout(() => { if (banner?.id === id) { banner = null; emit(); } }, 5000);
}

// "It's a match!" right when you save something a friend also wants.
function announceMatch(movie: Movie) {
  const people = friendsWhoWant(movie, together.groups) as string[];
  if (!people.length) return;
  // The banner already told them, so these matches don't also count as new on the Together tab.
  state.seenMatches = [...new Set([...(state.seenMatches || []), ...together.groups.map(group => `${group.id}:${movie.id}`)])].slice(-500);
  save();
  const names = people.length > 2 ? `${people.slice(0, 2).join(', ')} +${people.length - 2}` : people.join(' & ');
  showBanner(t('It’s a match!'), people.length === 1 ? t('{name} also wants to watch {title}', { name: names, title: movie.title }) : t('{names} also want to watch {title}', { names, title: movie.title }), movie.id);
}

// Matches you haven't looked at yet (for the Together tab badge).
export function matchesFor(group: Group): Match[] { return groupMatches(group, state); }
export function newMatchCount(): number {
  const seen = new Set<string>(state.seenMatches || []);
  return together.groups.reduce((sum, group) => sum + matchesFor(group).filter(match => !seen.has(match.key)).length, 0) + together.invites.length;
}
export function markMatchesSeen() {
  const keys = new Set<string>(state.seenMatches || []);
  const before = keys.size;
  for (const group of together.groups) for (const match of matchesFor(group)) keys.add(match.key);
  if (keys.size === before) return;
  state.seenMatches = [...keys].slice(-500);
  save();
  emit();
}

export async function refreshTogether() {
  if (!supabase || !account || together.loading) return;
  together.loading = true;
  emit();
  try {
    const data = await loadTogether();
    together.groups = data.groups;
    together.invites = data.invites;
    together.error = '';
    together.loaded = true;
  } catch (error: any) {
    together.error = error?.message || t('Couldn’t load your groups.');
  } finally {
    together.loading = false;
    emit();
  }
}

async function onSignedIn(user: any) {
  setSyncUser(user);
  account = { email: user.email || '', name: '' };
  emit();
  try {
    if (await fullSync(state)) { save(); rankQueue(); }
    account = { email: user.email || '', name: await myDisplayName() };
  } catch (error) { console.warn('[sync]', error); }
  emit();
  refreshTogether();
}

if (supabase) {
  setSyncClient(supabase);
  supabase.auth.getSession().then(({ data }) => { if (data.session?.user) onSignedIn(data.session.user); });
  supabase.auth.onAuthStateChange((event, session) => {
    const user = session?.user || null;
    if (event === 'SIGNED_IN' && user && user.id !== syncUser()?.id) onSignedIn(user);
    if (event === 'SIGNED_OUT') { setSyncUser(null); account = null; together.groups = []; together.invites = []; together.loaded = false; emit(); }
  });
  // Sign-in link from the email: Supabase sends the session back in the link's #fragment.
  const fromLink = async (url: string | null) => {
    const hash = url?.split('#')[1];
    if (!hash) return;
    const params = new URLSearchParams(hash);
    const access_token = params.get('access_token');
    const refresh_token = params.get('refresh_token');
    if (!access_token || !refresh_token) return;
    const { error } = await supabase!.auth.setSession({ access_token, refresh_token });
    if (error) console.warn('[auth] link', error.message);
  };
  ExpoLinking.getInitialURL().then(fromLink);
  ExpoLinking.addEventListener('url', event => { fromLink(event.url); });
  // Coming back to the app: pick up friends' new saves.
  AppState.addEventListener('change', status => { if (status === 'active' && account) refreshTogether(); });
}

// Sign in with an 8-digit code sent by email (works in Expo Go, no links or redirects needed).
export async function sendSignInCode(email: string) {
  if (!supabase) throw new Error(t('Accounts aren’t set up for this app yet.'));
  if (!isEmail(email)) throw new Error(t('Enter a valid email address.'));
  // The email has a code (with custom SMTP) or a link; the link opens the app back on the sign-in screen.
  const { error } = await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true, emailRedirectTo: ExpoLinking.createURL('signin') } });
  if (error) throw error;
}

export async function verifySignInCode(email: string, code: string) {
  if (!supabase) return;
  const { data, error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.replace(/\D/g, ''), type: 'email' });
  if (error) throw error;
  if (data.user) await onSignedIn(data.user);
}

export async function signOutAccount() {
  await supabase?.auth.signOut();
  setSyncUser(null);
  account = null;
  together.groups = [];
  together.invites = [];
  together.loaded = false;
  emit();
}

export async function saveDisplayName(name: string) {
  await setDisplayName(name);
  if (account) account = { ...account, name: name.trim() };
  emit();
  refreshTogether();
}

export async function newGroup(name: string, emails: string[]) {
  const id = await createGroup(name);
  for (const email of emails) await inviteToGroup(id, email);
  await refreshTogether();
  return id as string;
}
export async function inviteFriend(groupId: string, email: string) { await inviteToGroup(groupId, email); await refreshTogether(); }
export async function acceptGroupInvite(id: string) { await acceptInvite(id); await refreshTogether(); }
export async function declineGroupInvite(id: string) { await declineInvite(id); await refreshTogether(); }
export async function cancelGroupInvite(id: string) { await cancelInvite(id); await refreshTogether(); }
export async function leaveWatchGroup(id: string) { await leaveGroup(id); await refreshTogether(); }
export const validEmail = (email: string) => isEmail(email) as boolean;
export const pushPrefs = () => pushProfile(state);

// ---------------------------------------------------------------- taste-vector catalog

// Downloaded from the dev server / deployment (public/catalog). Until it arrives, Discover uses TMDB lanes.
// Parents guide levels (small file, refreshed each launch; the last copy works offline).
loadParentsGuide(apiBase, storage).then(() => emit()).catch(() => {});
export const parentsGuideFor = (id: number) => parentsGuide(id) as null | Record<'language' | 'drugs' | 'violence' | 'sex' | 'themes', number>;

loadCatalog(apiBase, readCatalog).then(() => {
  restoreReleases(storage);
  ensureTaste(state);
  save();
  feed.queue = [];
  rankQueue();
  emit();
  // New releases since the catalog was built: checked about once a day, then ranked like everything else.
  refreshReleases({ storage, region: state.prefs.region, list: recentReleases, signals: releaseSignals })
    .then(added => { if (added) { feed.queue = []; rankQueue(); emit(); } })
    .catch((error: any) => console.warn('[releases]', error?.message));
}).catch((error: any) => console.warn('[catalog]', error?.message));

// ---------------------------------------------------------------- first run: "pick movies you love"

export const catalogLoaded = () => catalogReady();
let choiceCache: Movie[] | null = null;
// Well-known films that span very different tastes (stable while the screen is open).
export function favoriteChoices(): Movie[] {
  if (!catalogReady()) return [];
  if (!choiceCache) choiceCache = onboardingChoices(36).map((movie: Movie) => remember(movie));
  return choiceCache;
}
export const lovedMovies = (): Movie[] => Object.values(state.library).filter((entry: any) => entry.reaction === 'seen-like').map((entry: any) => entry.movie);
export function toggleLoved(movie: Movie) {
  if (entryFor(movie)?.reaction === 'seen-like') unmarkSeen(movie);
  else markSeen(movie, 'seen-like');
}
