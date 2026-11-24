'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
// Tab-aware: the bottom inset includes the native tab bar, so the last rows aren't hidden behind it.
import { SafeAreaView } from 'react-native-screens/experimental';

import { useEngine, watched, watchlist } from '@/lib/engine';
import { Button, Group, LargeTitle, Poster, Row, Stars, usePalette } from '@/lib/ui';

export default function WatchlistScreen() {
  useEngine();
  const p = usePalette();
  const [segment, setSegment] = useState<'want' | 'seen'>('want');
  const toWatch = watchlist();
  const seen = watched();
  const entries = segment === 'want' ? toWatch : seen;

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: p.bg }]} edges={{ top: true, bottom: true }}>
      <FlatList
        contentInsetAdjustmentBehavior="never"
        data={entries}
        keyExtractor={entry => String(entry.movie.id)}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListHeaderComponent={
          <>
            <LargeTitle>Watchlist</LargeTitle>
            <View style={[styles.segment, { backgroundColor: p.fill }]}>
              {([['want', `To Watch${toWatch.length ? ` (${toWatch.length})` : ''}`], ['seen', `Watched${seen.length ? ` (${seen.length})` : ''}`]] as const).map(([key, label]) => (
                <Pressable key={key} onPress={() => setSegment(key)} style={[styles.segmentButton, segment === key && { backgroundColor: p.segmentOn }]}>
                  <Text style={[styles.segmentText, { color: p.label, fontWeight: segment === key ? '600' : '500' }]}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: p.label }]}>{segment === 'want' ? 'Nothing saved yet' : 'No watched movies yet'}</Text>
            <Text style={[styles.emptyBody, { color: p.label2 }]}>{segment === 'want' ? 'Swipe right on a movie in Discover to save it here.' : 'Swipe up or down on movies you’ve seen, or rate them.'}</Text>
            {segment === 'want' ? <Button title="Start Discovering" onPress={() => router.navigate('/')} /> : null}
          </View>
        }
        renderItem={({ item: entry, index }) => {
          const first = index === 0;
          const last = index === entries.length - 1;
          return (
            <Group style={{ borderRadius: 0, borderTopLeftRadius: first ? 12 : 0, borderTopRightRadius: first ? 12 : 0, borderBottomLeftRadius: last ? 12 : 0, borderBottomRightRadius: last ? 12 : 0 }}>
              <Row
                title={entry.movie.title}
                subtitle={segment === 'seen' && entry.rating ? <Stars value={entry.rating} size={16} /> : [entry.movie.year, (entry.movie.genres || []).join(', ')].filter(Boolean).join(' · ')}
                left={<Poster movie={entry.movie} size="w154" style={styles.thumb} />}
                onPress={() => router.push(`/movie/${entry.movie.id}` as any)}
                last={last}
              />
            </Group>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  segment: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 16, padding: 2, borderRadius: 9 },
  segmentButton: { flex: 1, minHeight: 30, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontSize: 13 },
  thumb: { width: 46, height: 69, borderRadius: 6 },
  empty: { alignItems: 'center', padding: 40, gap: 10 },
  emptyTitle: { fontSize: 22, fontWeight: '700' },
  emptyBody: { fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: 8 },
});
