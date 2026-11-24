'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { router } from 'expo-router';
import { Alert, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
// Tab-aware: the bottom inset includes the native tab bar, so the last rows aren't hidden behind it.
import { SafeAreaView } from 'react-native-screens/experimental';

import { eraseAll, learnedSummary, ratingLabel, resetTaste, setMaxRating, setRatingMode, useEngine, watched, watchlist } from '@/lib/engine';
import { Group, Icon, LargeTitle, Row, SectionFooter, SectionHeader, usePalette } from '@/lib/ui';
import { REGIONS } from '../../../../src/constants.js';

const summary = (items: string[], empty = 'None') => (items.length ? (items.length > 2 ? `${items.slice(0, 2).join(', ')} +${items.length - 2}` : items.join(', ')) : empty);

function confirm(title: string, message: string, action: string, onConfirm: () => void) {
  if (Platform.OS === 'web') { if (window.confirm(`${title}\n\n${message}`)) onConfirm(); return; }
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: action, style: 'destructive', onPress: onConfirm }]);
}

export default function ProfileScreen() {
  const state = useEngine();
  const p = usePalette();
  const prefs = state.prefs;
  const hideR = prefs.ratingMode !== 'only' && ['G', 'PG', 'PG-13'].includes(prefs.maxRating);
  const learned = learnedSummary();
  const serviceNames = [...prefs.services.map((s: any) => s.name), ...(prefs.includeFree ? ['Free'] : [])];
  const servicesLabel = serviceNames.length ? `${prefs.servicesOnly ? 'Only ' : ''}${summary(serviceNames)}` : 'Not set';
  const favorites = prefs.genres.length ? `${prefs.genreMode === 'only' ? 'Only ' : ''}${summary(prefs.genres)}` : 'None';
  const iconBox = (color: string, name: any, fallback: string) => (
    <View style={[styles.iconBox, { backgroundColor: color }]}><Icon name={name} fallback={fallback} size={17} color="#fff" /></View>
  );

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: p.bg }]} edges={{ top: true, bottom: true }}>
      <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={{ paddingBottom: 32 }}>
        <LargeTitle>Profile</LargeTitle>

        <View style={styles.stats}>
          {[[watchlist().length, 'To Watch'], [watched().length, 'Watched'], [state.decided.length, 'Swiped']].map(([n, label]) => (
            <View key={label as string} style={[styles.stat, { backgroundColor: p.cell }]}>
              <Text style={[styles.statNumber, { color: p.label }]}>{n}</Text>
              <Text style={[styles.statLabel, { color: p.label2 }]}>{label}</Text>
            </View>
          ))}
        </View>

        <SectionHeader>Your taste</SectionHeader>
        <Group>
          <Row title="Favorite Genres" value={favorites} left={iconBox(p.purple, 'theatermasks.fill', '🎭')} onPress={() => router.push('/genres')} />
          <Row title="Hidden Genres" value={summary(prefs.excludedGenres)} left={iconBox(p.red, 'eye.slash.fill', '🚫')} onPress={() => router.push('/hidden-genres' as any)} />
          <Row title="Actors & Directors" value={summary(prefs.people.map((x: any) => x.name))} left={iconBox(p.orange, 'person.2.fill', '👥')} onPress={() => router.push('/people')} last />
        </Group>
        <SectionFooter>These steer what Discover shows you. Hidden genres never appear in Discover, Trending or Tonight.</SectionFooter>

        <SectionHeader>What WannaWatch learned</SectionHeader>
        <Group>
          <Row title="You enjoy" subtitle={learned.likes.length ? learned.likes.join(', ') : 'Still learning…'} />
          <Row title="Not your thing" subtitle={learned.dislikes.length ? learned.dislikes.join(', ') : '—'} last />
        </Group>
        <SectionFooter>{`Learned from ${learned.signals} swipes and ratings. Loving or rating a movie teaches more than passing on it.`}</SectionFooter>

        <SectionHeader>Discovery</SectionHeader>
        <Group>
          <Row title="My Services" value={servicesLabel} left={iconBox(p.blue, 'play.tv.fill', '▶')} onPress={() => router.push('/services' as any)} />
          <Row title="Streaming Region" value={REGIONS[prefs.region as keyof typeof REGIONS] || prefs.region} left={iconBox(p.green, 'tv.fill', '📺')} onPress={() => router.push('/region')} />
          <Row
            title="Hide R-Rated Movies"
            left={iconBox(p.red, 'shield.fill', '🛡')}
            right={<Switch value={hideR} onValueChange={on => { if (on) setRatingMode('max'); setMaxRating(on ? (['G', 'PG'].includes(prefs.maxRating) ? prefs.maxRating : 'PG-13') : null); }} />}
          />
          <Row title="Content Rating" value={ratingLabel()} left={iconBox(p.gray, 'checkmark.shield.fill', '🛡')} onPress={() => router.push('/rating' as any)} last />
        </Group>
        <SectionFooter>{hideR ? 'R, NC-17 and adult movies are hidden from Discover, Search and Tonight.' : 'Adult (18+) content is always hidden. Use Content Rating to show only certain ratings.'}</SectionFooter>

        <SectionHeader> </SectionHeader>
        <Group>
          <Row title="Reset Taste Profile" centered onPress={() => confirm('Reset taste profile?', 'Your watchlist and ratings stay. Movies you passed on can show up again.', 'Reset', resetTaste)} />
          <Row title="Erase All Data" centered destructive last onPress={() => confirm('Erase all data?', 'This removes your watchlist, ratings and preferences from this phone. It can’t be undone.', 'Erase', eraseAll)} />
        </Group>
        <SectionFooter>Movie data and images from TMDB. Streaming availability from JustWatch. This product uses the TMDB API but is not endorsed or certified by TMDB.</SectionFooter>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  stats: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginTop: 4 },
  stat: { flex: 1, borderRadius: 12, padding: 12 },
  statNumber: { fontSize: 26, fontWeight: '700' },
  statLabel: { fontSize: 13, marginTop: 2 },
  iconBox: { width: 30, height: 30, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
});
