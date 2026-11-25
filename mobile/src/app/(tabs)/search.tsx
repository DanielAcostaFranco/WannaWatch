'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
// Tab-aware: the bottom inset includes the native tab bar, so the last rows aren't hidden behind it.
import { SafeAreaView } from 'react-native-screens/experimental';

import { entryFor, loadTrending, search, useEngine, type Movie } from '@/lib/engine';
import { genreList, Group, LargeTitle, Poster, Row, usePalette } from '@/lib/ui';
import { t } from '@/lib/i18n';

const open = (movie: Movie) => router.push(`/movie/${movie.id}` as any);

export default function SearchScreen() {
  const state = useEngine();
  const p = usePalette();
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState('');
  // Each answer remembers which query / rating limit it was for, so stale answers are simply ignored.
  const filter = state.prefs.maxRating || 'any';
  const q = query.trim();
  const [found, setFound] = useState<{ key: string; items: Movie[]; error: string } | null>(null);
  const [trendingData, setTrendingData] = useState<{ key: string; items: Movie[]; error: string } | null>(null);
  const searchKey = `${filter}:${q}`;
  const results = found?.key === searchKey ? found.items : null;
  const loading = Boolean(q) && found?.key !== searchKey;
  const trending = trendingData?.key === filter ? trendingData?.items ?? null : null;
  const error = (q ? (found?.key === searchKey ? found.error : '') : (trendingData?.key === filter ? trendingData?.error ?? '' : ''));

  useEffect(() => {
    let live = true;
    loadTrending()
      .then(items => { if (live) setTrendingData({ key: filter, items, error: '' }); })
      .catch((e: any) => { if (live) setTrendingData({ key: filter, items: [], error: e?.message || t('Can’t load trending movies.') }); });
    return () => { live = false; };
  }, [filter]);

  useEffect(() => {
    if (!q) return;
    let live = true;
    const timer = setTimeout(() => {
      search(q)
        .then(items => { if (live) setFound({ key: searchKey, items, error: '' }); })
        .catch((e: any) => { if (live) setFound({ key: searchKey, items: [], error: e?.message || t('Search isn’t available.') }); });
    }, 280);
    return () => { live = false; clearTimeout(timer); };
  }, [q, searchKey]);

  const tile = (width - 32 - 24) / 3;
  const header = (
    <>
      <LargeTitle>{t('Search')}</LargeTitle>
      <View style={[styles.field, { backgroundColor: p.fill }]}>
        <Text style={{ color: p.label2, fontSize: 16 }}>⌕</Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('Movies')}
          placeholderTextColor={p.label2}
          style={[styles.input, { color: p.label }]}
          returnKeyType="search"
          autoCorrect={false}
          clearButtonMode="while-editing"
        />
      </View>
      {error ? <Text style={[styles.message, { color: p.label2 }]}>{error}</Text> : null}
    </>
  );

  if (query.trim()) {
    return (
      <SafeAreaView style={[styles.fill, { backgroundColor: p.bg }]} edges={{ top: true, bottom: true }}>
        <FlatList
          contentInsetAdjustmentBehavior="never"
          data={results || []}
          keyExtractor={item => String(item.id)}
          keyboardDismissMode="on-drag"
          ListHeaderComponent={header}
          ListEmptyComponent={loading ? <ActivityIndicator style={{ marginTop: 32 }} /> : <Text style={[styles.message, { color: p.label2 }]}>{t('No results for “{query}”', { query: query.trim() })}</Text>}
          renderItem={({ item, index }) => {
            const entry = entryFor(item);
            const first = index === 0;
            const last = index === (results?.length || 0) - 1;
            return (
              <Group style={{ borderRadius: 0, borderTopLeftRadius: first ? 12 : 0, borderTopRightRadius: first ? 12 : 0, borderBottomLeftRadius: last ? 12 : 0, borderBottomRightRadius: last ? 12 : 0 }}>
                <Row
                  title={item.title}
                  subtitle={[item.year, genreList(item.genres)].filter(Boolean).join(' · ')}
                  left={<Poster movie={item} size="w154" style={styles.thumb} />}
                  value={entry?.status === 'watchlist' ? '🔖' : entry?.reaction === 'seen-like' ? '♥' : undefined}
                  onPress={() => open(item)}
                  last={last}
                />
              </Group>
            );
          }}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: p.bg }]} edges={{ top: true, bottom: true }}>
      <FlatList
        contentInsetAdjustmentBehavior="never"
        data={trending || []}
        key="grid"
        numColumns={3}
        keyExtractor={item => String(item.id)}
        keyboardDismissMode="on-drag"
        columnWrapperStyle={{ gap: 12, paddingHorizontal: 16 }}
        contentContainerStyle={{ gap: 16, paddingBottom: 24 }}
        ListHeaderComponent={<>{header}<Text style={[styles.section, { color: p.label }]}>{t('Trending This Week')}</Text></>}
        ListEmptyComponent={error ? undefined : <ActivityIndicator style={{ marginTop: 32 }} />}
        renderItem={({ item }) => (
          <Pressable onPress={() => open(item)} style={({ pressed }) => [{ width: tile, opacity: pressed ? 0.7 : 1 }]}>
            <Poster movie={item} style={{ width: tile, height: tile * 1.5, borderRadius: 10 }} />
            <Text numberOfLines={2} style={[styles.tileTitle, { color: p.label }]}>{item.title}</Text>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, borderRadius: 10, marginHorizontal: 16, marginBottom: 12, paddingHorizontal: 8 },
  input: { flex: 1, fontSize: 17, height: '100%' },
  message: { textAlign: 'center', padding: 24, fontSize: 15 },
  section: { fontSize: 22, fontWeight: '700', paddingHorizontal: 16, marginTop: 4, marginBottom: 4 },
  thumb: { width: 46, height: 69, borderRadius: 6 },
  tileTitle: { fontSize: 12, fontWeight: '500', marginTop: 6 },
});
