'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
// Tab-aware: the bottom inset includes the native tab bar, so the last rows aren't hidden behind it.
import { SafeAreaView } from 'react-native-screens/experimental';

import { loadWatchlistAvailability, pickWatchlistMovie, rankedWatchlist, shortServiceName, useEngine, watched, type RankedWatch } from '@/lib/engine';
import { Button, genreList, Group, Icon, LargeTitle, Poster, Row, SectionHeader, Stars, usePalette } from '@/lib/ui';
import { t } from '@/lib/i18n';

export default function WatchlistScreen() {
  useEngine();
  const p = usePalette();
  const [segment, setSegment] = useState<'want' | 'seen'>('want');
  const toWatch = rankedWatchlist();
  const seen = watched();
  const entries: { movie: any; rating?: number; item?: RankedWatch; header?: string }[] = segment === 'want'
    ? toWatch.map((item, i) => ({
        movie: item.movie, item,
        // Section headers only when both groups exist.
        header: toWatch.some(x => x.tier <= 1) && toWatch.some(x => x.tier > 1) ? (i === 0 ? 'Watch Now' : item.tier > 1 && toWatch[i - 1].tier <= 1 ? 'More to Watch' : undefined) : undefined,
      }))
    : seen;
  const toWatchCount = toWatch.length;
  useEffect(() => { if (segment === 'want') loadWatchlistAvailability(); }, [segment, toWatchCount]);

  const pickForMe = () => {
    const pick = pickWatchlistMovie();
    if (pick) router.push(`/movie/${pick.id}?from=watchlist` as any);
  };
  const whereText = (item?: RankedWatch) => !item ? '' : item.where.mine ? t('On {service}', { service: shortServiceName(item.where.mine.name) })
    : item.where.free ? t('Free on {service}', { service: shortServiceName(item.where.free.name) })
    : item.elsewhere ? t('On {service}', { service: shortServiceName(item.elsewhere.name) }) : item.tier === 3 ? t('Not streaming') : '';

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: p.bg }]} edges={{ top: true, bottom: true }}>
      <FlatList
        contentInsetAdjustmentBehavior="never"
        data={entries}
        keyExtractor={entry => String(entry.movie.id)}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListHeaderComponent={
          <>
            <LargeTitle>{t('Watchlist')}</LargeTitle>
            <View style={[styles.segment, { backgroundColor: p.fill }]}>
              {([['want', `${t('To Watch')}${toWatch.length ? ` (${toWatch.length})` : ''}`], ['seen', `${t('Watched')}${seen.length ? ` (${seen.length})` : ''}`]] as const).map(([key, label]) => (
                <Pressable key={key} onPress={() => setSegment(key)} style={[styles.segmentButton, segment === key && { backgroundColor: p.segmentOn }]}>
                  <Text style={[styles.segmentText, { color: p.label, fontWeight: segment === key ? '600' : '500' }]}>{label}</Text>
                </Pressable>
              ))}
            </View>
            {segment === 'want' && toWatch.length >= 2 ? (
              <Group style={{ marginBottom: 18 }}>
                <Row
                  title={t('Pick One for Me')}
                  subtitle={t('The best match you can watch right now')}
                  left={<View style={[styles.pickIcon, { backgroundColor: p.tint }]}><Icon name="wand.and.stars" fallback="✦" size={17} color="#fff" /></View>}
                  onPress={pickForMe}
                  last
                />
              </Group>
            ) : null}
          </>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: p.label }]}>{segment === 'want' ? t('Nothing saved yet') : t('No watched movies yet')}</Text>
            <Text style={[styles.emptyBody, { color: p.label2 }]}>{segment === 'want' ? t('Swipe right on a movie in Discover to save it here.') : t('Swipe up or down on movies you’ve seen, or rate them.')}</Text>
            {segment === 'want' ? <Button title={t('Start Discovering')} onPress={() => router.navigate('/')} /> : null}
          </View>
        }
        renderItem={({ item: entry, index }) => {
          const first = index === 0 || Boolean(entry.header);
          const last = index === entries.length - 1 || Boolean(entries[index + 1]?.header);
          const where = whereText(entry.item);
          const now = Boolean(entry.item && entry.item.tier <= 1);
          return (
            <>
            {entry.header ? <SectionHeader>{entry.header}</SectionHeader> : null}
            <Group style={{ borderRadius: 0, borderTopLeftRadius: first ? 12 : 0, borderTopRightRadius: first ? 12 : 0, borderBottomLeftRadius: last ? 12 : 0, borderBottomRightRadius: last ? 12 : 0 }}>
              <Row
                title={entry.movie.title}
                subtitle={segment === 'seen' && entry.rating ? <Stars value={entry.rating} size={16} /> : (
                  <View>
                    <Text style={[styles.sub, { color: p.label2 }]} numberOfLines={1}>{[entry.movie.year, genreList(entry.movie.genres)].filter(Boolean).join(' · ')}</Text>
                    {where ? <Text style={[styles.sub, { color: now ? p.green : p.label2, fontWeight: now ? '600' : '400' }]}>{where}</Text> : null}
                  </View>
                )}
                left={<Poster movie={entry.movie} size="w154" style={styles.thumb} />}
                onPress={() => router.push(`/movie/${entry.movie.id}` as any)}
                last={last}
              />
            </Group>
            </>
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
  sub: { fontSize: 13, marginTop: 1 },
  pickIcon: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 46, height: 69, borderRadius: 6 },
  empty: { alignItems: 'center', padding: 40, gap: 10 },
  emptyTitle: { fontSize: 22, fontWeight: '700' },
  emptyBody: { fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: 8 },
});
