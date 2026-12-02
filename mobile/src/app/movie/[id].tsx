'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';

import { ParentsGuide } from '@/components/parents-guide';
import { TrailerPlayer } from '@/components/trailer-player';
import { ensureDetails, entryFor, findMovie, markSeen, rate, toggleWatchlist, pickWatchlistMovie, tonightPick, unmarkSeen, useEngine, watchlist, watchOn } from '@/lib/engine';
import { Button, genreList, Group, Icon, metaLine, Poster, Row, SectionFooter, SectionHeader, Stars, usePalette } from '@/lib/ui';
import { REGIONS } from '../../../../src/constants.js';
import { imageUrl } from '../../../../src/tmdb.js';
import { t } from '@/lib/i18n';

export default function MovieScreen() {
  const { id, tonight, from, skip } = useLocalSearchParams<{ id: string; tonight?: string; from?: string; skip?: string }>();
  const state = useEngine();
  const p = usePalette();
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  // Trailer plays inline in the header; tied to the movie id so it stops when you move to another film.
  const [playingId, setPlayingId] = useState<number | null>(null);
  const scroller = useRef<ScrollViewInstance>(null);
  const movie = findMovie(Number(id));

  useEffect(() => {
    // Opened by link or after a reload: the movie may not be in memory yet, so load it by id.
    ensureDetails(movie || { id: Number(id) }).catch((e: any) => setError(e?.message || t('Couldn’t load details.')));
  }, [id, state.prefs.region]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!movie) {
    return (
      <View style={[styles.fill, styles.center, { backgroundColor: p.elevated }]}>
        {error ? <Text style={{ color: p.label2 }}>{error}</Text> : <ActivityIndicator />}
      </View>
    );
  }

  const entry = entryFor(movie);
  const onWatchlist = entry?.status === 'watchlist';
  const details = movie.details;
  const providers = details?.providers;
  const rentBuy = providers ? [...providers.rent, ...providers.buy].filter((item: any, i: number, all: any[]) => all.findIndex(o => o.id === item.id) === i) : [];
  const backdrop = movie.backdrop ? imageUrl(movie.backdrop, 'w1280') : imageUrl(movie.poster, 'w780');
  const mine = new Set((state.prefs.services || []).map((service: any) => service.id));
  const region = REGIONS[state.prefs.region as keyof typeof REGIONS] || state.prefs.region;

  const playing = Boolean(details?.trailer) && playingId === movie.id;
  const playTrailer = () => { setPlayingId(movie.id); scroller.current?.scrollTo({ y: 0, animated: true }); };

  const pickAnother = async () => {
    setPicking(true);
    try {
      const pick = await tonightPick(movie.id);
      if (pick) router.replace(`/movie/${pick.id}?tonight=1` as any);
    } finally { setPicking(false); }
  };

  // "Pick One for Me" from the Watchlist: cycle through it without repeating until all were offered.
  const pickAnotherSaved = () => {
    const seen = [...(skip ? skip.split(',').map(Number) : []), movie.id];
    const skipped = seen.length >= watchlist().length ? [movie.id] : seen; // everything offered: start over
    const next = pickWatchlistMovie(skipped);
    if (next && next.id !== movie.id) router.replace(`/movie/${next.id}?from=watchlist&skip=${skipped.join(',')}` as any);
  };

  return (
    <View style={[styles.fill, { backgroundColor: p.elevated }]}>
      <ScrollView ref={scroller} contentContainerStyle={{ paddingBottom: 48 }}>
        <View style={styles.hero}>
          {playing ? (
            <>
              <TrailerPlayer videoId={details.trailer} />
              <Pressable style={styles.closeTrailer} onPress={() => setPlayingId(null)} hitSlop={8} accessibilityLabel={t('Close trailer')}>
                <Text style={styles.closeTrailerText}>✕</Text>
              </Pressable>
            </>
          ) : (
            <>
              {backdrop ? <Image source={{ uri: backdrop }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
              <LinearGradient colors={['rgba(0,0,0,0.3)', 'transparent', 'transparent', p.elevated]} locations={[0, 0.35, 0.55, 1]} style={StyleSheet.absoluteFill} />
              {details?.trailer ? (
                <Pressable style={styles.play} onPress={playTrailer} accessibilityLabel={t('Play trailer')}>
                  <Icon name="play.fill" fallback="▶" size={26} color="#fff" />
                </Pressable>
              ) : null}
            </>
          )}
        </View>

        {tonight ? (
          <View style={styles.tonightBar}>
            <Text style={[styles.tonightLabel, { color: p.tint }]}>✦ {t('Tonight’s Pick').toUpperCase()}</Text>
            <Pressable onPress={pickAnother} disabled={picking}><Text style={[styles.link, { color: p.tint }]}>{picking ? t('Picking…') : t('Pick Another')}</Text></Pressable>
          </View>
        ) : from === 'watchlist' ? (
          <View style={styles.tonightBar}>
            <Text style={[styles.tonightLabel, { color: p.tint }]}>{t('From Your Watchlist').toUpperCase()}</Text>
            <Pressable onPress={pickAnotherSaved}><Text style={[styles.link, { color: p.tint }]}>{t('Pick Another')}</Text></Pressable>
          </View>
        ) : null}

        <View style={[styles.titleBlock, playing && { marginTop: 16 }]}>
          <Poster movie={movie} size="w185" style={styles.poster} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: p.label }]}>{movie.title}</Text>
            <Text style={[styles.meta, { color: p.label2 }]}>{metaLine(movie)}</Text>
            <Text style={[styles.meta, { color: p.label2 }]}>{genreList(movie.genres)}</Text>
            {movie.voteAverage ? <Text style={[styles.meta, { color: p.label2 }]}><Text style={{ color: p.orange }}>★</Text> <Text style={{ color: p.label, fontWeight: '700' }}>{movie.voteAverage.toFixed(1)}</Text> TMDB</Text> : null}
          </View>
        </View>

        <View style={styles.buttons}>
          <Button style={{ flex: 1 }} kind={onWatchlist ? 'tinted' : 'filled'} title={onWatchlist ? `✓ ${t('On Watchlist')}` : `＋ ${t('Watchlist')}`} onPress={() => toggleWatchlist(movie)} />
          {details?.trailer && !playing ? <Button style={{ flex: 1 }} kind="gray" title={`▶ ${t('Trailer')}`} onPress={playTrailer} /> : null}
        </View>

        {details?.tagline ? <Text style={[styles.tagline, { color: p.label2 }]}>{details.tagline}</Text> : null}
        {movie.overview ? <Text style={[styles.overview, { color: p.label }]}>{movie.overview}</Text> : null}

        <ParentsGuide movieId={movie.id} />

        <SectionHeader>{t('Have you seen it?')}</SectionHeader>
        <Group>
          <View style={[styles.segment, { backgroundColor: p.fill }]}>
            {(['seen-like', 'seen-dislike'] as const).map(reaction => {
              const on = entry?.reaction === reaction;
              return (
                <Pressable key={reaction} onPress={() => !on && markSeen(movie, reaction)} style={[styles.segmentButton, on && { backgroundColor: p.segmentOn }]}>
                  <Text style={[styles.segmentText, { color: on ? p.tint : p.label }]}>{reaction === 'seen-like' ? '♥ Loved It' : '👎 Not for Me'}</Text>
                </Pressable>
              );
            })}
          </View>
          <Row title={t('Your Rating')} right={<Stars value={entry?.rating ?? null} onChange={n => rate(movie, n)} />} last={entry?.status !== 'seen'} />
          {entry?.status === 'seen' ? <Row title={t('Mark as Not Seen')} destructive centered last onPress={() => unmarkSeen(movie)} /> : null}
        </Group>

        {!details ? (
          <View style={styles.center}>{error ? <Text style={{ color: p.label2 }}>{error}</Text> : <ActivityIndicator style={{ marginTop: 24 }} />}</View>
        ) : (
          <>
            <SectionHeader>{`${t('Where to Watch')} · ${t(region)}`}</SectionHeader>
            {providers.stream.length ? (
              <Group>
                {[...providers.stream].sort((a: any, b: any) => Number(mine.has(b.id)) - Number(mine.has(a.id))).map((item: any, i: number) => (
                  <Row key={item.id} title={item.name} onPress={() => watchOn(movie, item.url)} last={i === providers.stream.length - 1}
                    subtitle={mine.has(item.id) ? 'Your service' : item.kind === 'ads' ? 'Free with ads' : item.kind === 'free' ? 'Free' : undefined}
                    left={item.logo ? <Image source={{ uri: item.logo }} style={styles.providerLogo} /> : undefined} right={<Text style={{ color: p.tint }}>↗</Text>} />
                ))}
              </Group>
            ) : <SectionFooter>{t('Not available to stream in {region} right now.', { region: t(region) })}</SectionFooter>}
            {rentBuy.length ? (
              <>
                <SectionHeader>{t('Rent or buy')}</SectionHeader>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
                  {rentBuy.map((item: any) => (
                    <Pressable key={item.id} style={styles.stripItem} onPress={() => watchOn(movie, item.url)}>
                      {item.logo ? <Image source={{ uri: item.logo }} style={styles.stripLogo} /> : null}
                      <Text numberOfLines={2} style={[styles.stripText, { color: p.label2 }]}>{item.name.replace(/ (Store|Movies|Video)$/, '')}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </>
            ) : null}
            <SectionFooter>{t('Availability from JustWatch via TMDB.')}</SectionFooter>

            {details.directors.length ? <Text style={[styles.credit, { color: p.label }]}><Text style={{ color: p.label2 }}>{t('Directed by')} </Text>{details.directors.map((d: any) => d.name).join(', ')}</Text> : null}
            {details.cast.length ? (
              <>
                <SectionHeader>{t('Cast')}</SectionHeader>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
                  {details.cast.slice(0, 12).map((person: any) => (
                    <View key={person.id} style={styles.cast}>
                      {person.photo ? <Image source={{ uri: imageUrl(person.photo, 'w185') }} style={styles.castPhoto} contentFit="cover" /> : <View style={[styles.castPhoto, { backgroundColor: p.fill }]} />}
                      <Text numberOfLines={2} style={[styles.castName, { color: p.label }]}>{person.name}</Text>
                      <Text numberOfLines={1} style={[styles.castRole, { color: p.label2 }]}>{person.character}</Text>
                    </View>
                  ))}
                </ScrollView>
              </>
            ) : null}
          </>
        )}
        <SectionFooter>{t('Movie data from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.')}</SectionFooter>
      </ScrollView>
      <Pressable style={styles.done} onPress={() => router.back()} accessibilityLabel={t('Close')}>
        <Text style={styles.doneText}>{t('Done')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', padding: 16 },
  hero: { aspectRatio: 16 / 9, backgroundColor: '#000' },
  play: { position: 'absolute', alignSelf: 'center', top: '35%', width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  closeTrailer: { position: 'absolute', top: 12, left: 12, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  closeTrailerText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  tonightBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 4 },
  tonightLabel: { fontSize: 14, fontWeight: '700', letterSpacing: 0.3 },
  link: { fontSize: 15, fontWeight: '600' },
  titleBlock: { flexDirection: 'row', gap: 14, alignItems: 'flex-end', paddingHorizontal: 16, marginTop: -48 },
  poster: { width: 96, height: 144, borderRadius: 9 },
  title: { fontSize: 24, fontWeight: '800', lineHeight: 27 },
  meta: { fontSize: 14, marginTop: 3 },
  buttons: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginTop: 18 },
  tagline: { fontStyle: 'italic', fontSize: 15, paddingHorizontal: 16, marginTop: 16 },
  overview: { fontSize: 16, lineHeight: 23, paddingHorizontal: 16, marginTop: 10 },
  segment: { flexDirection: 'row', margin: 8, padding: 2, borderRadius: 9 },
  segmentButton: { flex: 1, minHeight: 34, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontSize: 14, fontWeight: '600' },
  providerLogo: { width: 32, height: 32, borderRadius: 7 },
  strip: { paddingHorizontal: 16, gap: 12 },
  stripItem: { width: 64, alignItems: 'center', gap: 5 },
  stripLogo: { width: 52, height: 52, borderRadius: 12 },
  stripText: { fontSize: 11, textAlign: 'center' },
  credit: { fontSize: 15, paddingHorizontal: 16, marginTop: 20 },
  cast: { width: 76, alignItems: 'center' },
  castPhoto: { width: 76, height: 76, borderRadius: 38, marginBottom: 6 },
  castName: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  castRole: { fontSize: 11, textAlign: 'center' },
  done: { position: 'absolute', top: 14, right: 14, paddingHorizontal: 13, paddingVertical: 6, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.45)' },
  doneText: { color: '#fff', fontSize: 15, fontWeight: '600' },
});
