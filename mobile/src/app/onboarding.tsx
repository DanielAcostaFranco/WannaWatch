'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DeckArea } from '@/components/deck-area';
import { catalogLoaded, favoriteChoices, finishOnboarding, lovedMovies, search, setOnboardingStep, toggleGenre, toggleLoved, useEngine } from '@/lib/engine';
import { Button, Chip, posterUri, usePalette } from '@/lib/ui';
import { CALIBRATION_TARGET, GENRES, LIMITS } from '../../../src/constants.js';
import { t } from '@/lib/i18n';

// Full-screen first-run flow (no tab bar). The root layout swaps to the tabs once onboarding is done.
function GenreStep() {
  const state = useEngine();
  const p = usePalette();
  const selected: string[] = state.prefs.genres;
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: p.bg }]} edges={['top', 'bottom']}>
      <ScrollView style={styles.fill} contentContainerStyle={styles.scroll}>
        <Text style={[styles.eyebrow, { color: p.tint }]}>{t('Welcome to WannaWatch').toUpperCase()}</Text>
        <Text style={[styles.title, { color: p.label }]}>{t('What do you love to watch?')}</Text>
        <Text style={[styles.body, { color: p.label2 }]}>{t('Pick up to {n} genres. Then rate a few movies and your feed is ready.', { n: LIMITS.genres })}</Text>
        <View style={styles.chips}>
          {Object.values(GENRES).sort((a, b) => t(a).localeCompare(t(b))).map(genre => (
            <Chip key={genre} label={genre} on={selected.includes(genre)} onPress={() => toggleGenre(genre)} />
          ))}
        </View>
      </ScrollView>
      <View style={[styles.footer, { borderTopColor: p.separator }]}>
        <Button title={selected.length ? t('Continue with {n}', { n: selected.length }) : t('Continue')} onPress={() => setOnboardingStep('calibrate')} />
      </View>
    </SafeAreaView>
  );
}

function CalibrateStep() {
  const state = useEngine();
  const p = usePalette();
  const done = Math.min(state.calibrated, CALIBRATION_TARGET);
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: p.bg }]} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <Pressable onPress={() => setOnboardingStep('favorites')} hitSlop={10}><Text style={[styles.link, { color: p.tint }]}>‹ {t('Back')}</Text></Pressable>
        <Pressable onPress={finishOnboarding} hitSlop={10}><Text style={[styles.link, { color: p.tint }]}>{t('Skip')}</Text></Pressable>
      </View>
      <View style={styles.calibrateHead}>
        <Text style={[styles.eyebrow, { color: p.tint }]}>{t('{done} of {total}', { done, total: CALIBRATION_TARGET }).toUpperCase()}</Text>
        <Text style={[styles.calibrateTitle, { color: p.label }]}>{t('Rate a few movies')}</Text>
        <Text style={[styles.body, { color: p.label2, marginTop: 4 }]}>{`→ ${t('watchlist')} · ← ${t('pass')} · ↑ ${t('loved it')} · ↓ ${t('not for me')}`}</Text>
        <View style={[styles.progress, { backgroundColor: p.fill }]}>
          <View style={[styles.progressFill, { backgroundColor: p.tint, width: `${(done / CALIBRATION_TARGET) * 100}%` }]} />
        </View>
      </View>
      <DeckArea onboarding />
    </SafeAreaView>
  );
}

// Step 1: tap movies you love. The strongest possible start for the taste model, for any kind of taste.
export function FavoritesStep({ onDone }: { onDone?: () => void } = {}) {
  useEngine();
  const p = usePalette();
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ q: string; items: any[] } | null>(null);
  const loved = lovedMovies();
  const lovedIds = new Set(loved.map((movie: any) => movie.id));
  const q = query.trim();
  useEffect(() => {
    if (q.length < 2) return;
    let live = true;
    const timer = setTimeout(() => { search(q).then(items => { if (live) setFound({ q, items }); }).catch(() => { if (live) setFound({ q, items: [] }); }); }, 300);
    return () => { live = false; clearTimeout(timer); };
  }, [q]);
  const searching = q.length >= 2;
  const results = searching && found?.q === q ? found.items : null;
  // Picked from search stay visible at the top of the grid.
  const choices = favoriteChoices();
  const grid = searching ? results || [] : [...loved.filter((movie: any) => !choices.some(c => c.id === movie.id)), ...choices];
  // Measured grid width (the window minus padding and, on web, a scrollbar).
  const [gridWidth, setGridWidth] = useState(width - 40);
  const columns = gridWidth > 660 ? 5 : 3;
  const tile = Math.floor((gridWidth - (columns - 1) * 10) / columns);
  const need = Math.max(0, 3 - loved.length);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: p.bg }]} edges={['top', 'bottom']}>
      <ScrollView style={styles.fill} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {onDone ? null : <Text style={[styles.eyebrow, { color: p.tint }]}>{t('Welcome to WannaWatch').toUpperCase()}</Text>}
        <Text style={[styles.title, { color: p.label }]}>{t('Pick movies you love')}</Text>
        <Text style={[styles.body, { color: p.label2 }]}>{t('Choose at least 3. The more you pick, the better your first recommendations.')}</Text>
        <View style={[styles.search, { backgroundColor: p.fill }]}>
          <Text style={{ color: p.label2 }}>⌕</Text>
          <TextInput value={query} onChangeText={setQuery} placeholder={t('Search for a movie you love')} placeholderTextColor={p.label2}
            style={[styles.searchInput, { color: p.label }]} autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search" />
        </View>
        {!catalogLoaded() && !searching ? <ActivityIndicator style={{ marginTop: 40 }} /> : null}
        {searching && !results ? <ActivityIndicator style={{ marginTop: 24 }} /> : null}
        <View style={styles.grid} onLayout={event => setGridWidth(event.nativeEvent.layout.width)}>
          {grid.map((movie: any) => {
            const on = lovedIds.has(movie.id);
            return (
              <Pressable key={movie.id} onPress={() => toggleLoved(movie)} style={{ width: tile }} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={movie.title}>
                <View style={[styles.tile, { width: tile, height: tile * 1.5, backgroundColor: p.fill, borderColor: on ? p.tint : 'transparent' }]}>
                  {posterUri(movie, 'w342') ? <Image source={{ uri: posterUri(movie, 'w342') }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} /> : null}
                  {on ? <View style={[styles.heart, { backgroundColor: p.tint }]}><Text style={styles.heartText}>♥</Text></View> : null}
                </View>
                <Text style={[styles.tileTitle, { color: p.label2 }]} numberOfLines={1}>{movie.title}</Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
      <View style={[styles.footer, { borderTopColor: p.separator }]}>
        {onDone
          ? <Button title={t('Done')} onPress={onDone} />
          : <Button title={need ? t('Pick {n} more', { n: need }) : t('Continue with {n}', { n: loved.length })} disabled={need > 0} onPress={() => setOnboardingStep('calibrate')} />}
      </View>
    </SafeAreaView>
  );
}

export default function OnboardingScreen() {
  const state = useEngine();
  return state.onboardingStep === 'calibrate' ? <CalibrateStep /> : state.onboardingStep === 'genres' && !catalogLoaded() ? <GenreStep /> : <FavoritesStep />;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 24 },
  eyebrow: { fontSize: 13, fontWeight: '600', letterSpacing: 0.3 },
  title: { fontSize: 32, lineHeight: 36, fontWeight: '700', marginTop: 6 },
  body: { fontSize: 16, lineHeight: 22, marginTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 },
  footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8, borderTopWidth: StyleSheet.hairlineWidth },
  bar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 },
  link: { fontSize: 17 },
  calibrateHead: { paddingHorizontal: 20, paddingBottom: 12 },
  calibrateTitle: { fontSize: 28, fontWeight: '700', marginTop: 2 },
  progress: { height: 4, borderRadius: 2, marginTop: 12, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 2 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 38, borderRadius: 10, paddingHorizontal: 10, marginTop: 18 },
  searchInput: { flex: 1, fontSize: 17, paddingVertical: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 },
  tile: { borderRadius: 10, overflow: 'hidden', borderWidth: 3 },
  tileTitle: { fontSize: 12, marginTop: 4 },
  heart: { position: 'absolute', right: 6, top: 6, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  heartText: { color: '#fff', fontSize: 14 },
});
