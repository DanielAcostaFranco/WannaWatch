'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { router } from 'expo-router';
import { Alert, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
// Tab-aware: the bottom inset includes the native tab bar, so the last rows aren't hidden behind it.
import { SafeAreaView } from 'react-native-screens/experimental';

import { accountsEnabled, currentAccount, eraseAll, learnedSummary, lovedMovies, ratingLabel, resetTaste, setMaxRating, setRatingMode, signOutAccount, useEngine, watched, watchlist } from '@/lib/engine';
import { Group, Icon, LargeTitle, Row, SectionFooter, SectionHeader, usePalette } from '@/lib/ui';
import { REGIONS } from '../../../../src/constants.js';
import { languageName, t } from '@/lib/i18n';

const summary = (items: string[], empty = 'None') => {
  const list = items.map(item => t(item));
  return list.length ? (list.length > 2 ? `${list.slice(0, 2).join(', ')} +${list.length - 2}` : list.join(', ')) : t(empty);
};

function confirm(title: string, message: string, action: string, onConfirm: () => void) {
  if (Platform.OS === 'web') { if (window.confirm(`${t(title)}\n\n${t(message)}`)) onConfirm(); return; }
  Alert.alert(t(title), t(message), [{ text: t('Cancel'), style: 'cancel' }, { text: t(action), style: 'destructive', onPress: onConfirm }]);
}

export default function ProfileScreen() {
  const state = useEngine();
  const p = usePalette();
  const prefs = state.prefs;
  const hideR = prefs.ratingMode !== 'only' && ['G', 'PG', 'PG-13'].includes(prefs.maxRating);
  const learned = learnedSummary();
  const account = currentAccount();
  const serviceNames = [...prefs.services.map((s: any) => s.name), ...(prefs.includeFree ? ['Free'] : [])];
  const servicesLabel = serviceNames.length ? (prefs.servicesOnly ? t('Only {list}', { list: summary(serviceNames) }) : summary(serviceNames)) : t('Not set');
  const favorites = prefs.genres.length ? (prefs.genreMode === 'only' ? t('Only {list}', { list: summary(prefs.genres) }) : summary(prefs.genres)) : t('None');
  const iconBox = (color: string, name: any, fallback: string) => (
    <View style={[styles.iconBox, { backgroundColor: color }]}><Icon name={name} fallback={fallback} size={17} color="#fff" /></View>
  );

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: p.bg }]} edges={{ top: true, bottom: true }}>
      <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={{ paddingBottom: 32 }}>
        <LargeTitle>{t('Profile')}</LargeTitle>

        {accountsEnabled ? (
          <Group style={{ marginBottom: 12 }}>
            {account ? (
              <Row title={account.name || account.email} subtitle={account.name ? account.email : t('Synced')}
                left={<View style={[styles.avatar, { backgroundColor: p.tint }]}><Text style={styles.avatarText}>{(account.name || account.email || '?')[0].toUpperCase()}</Text></View>}
                onPress={() => router.push('/signin' as any)} last />
            ) : (
              <Row title={t('Sign In')} subtitle={t('Sync your lists and watch together with friends')}
                left={<View style={[styles.avatar, { backgroundColor: p.fill }]}><Icon name="person.fill" fallback="👤" size={20} color={p.label2} /></View>}
                onPress={() => router.push('/signin' as any)} last />
            )}
          </Group>
        ) : null}

        <View style={styles.stats}>
          {[[watchlist().length, 'To Watch'], [watched().length, 'Watched'], [state.decided.length, 'Swiped']].map(([n, label]) => (
            <View key={label as string} style={[styles.stat, { backgroundColor: p.cell }]}>
              <Text style={[styles.statNumber, { color: p.label }]}>{n}</Text>
              <Text style={[styles.statLabel, { color: p.label2 }]}>{t(label as string)}</Text>
            </View>
          ))}
        </View>

        <SectionHeader>{t('Your Taste')}</SectionHeader>
        <Group>
          <Row title={t('Movies You Love')} value={String(lovedMovies().length)} left={iconBox(p.pink, 'heart.fill', '♥')} onPress={() => router.push('/favorites' as any)} />
          <Row title={t('Favorite Genres')} value={favorites} left={iconBox(p.purple, 'theatermasks.fill', '🎭')} onPress={() => router.push('/genres')} />
          <Row title={t('Hidden Genres')} value={summary(prefs.excludedGenres)} left={iconBox(p.red, 'eye.slash.fill', '🚫')} onPress={() => router.push('/hidden-genres' as any)} />
          <Row title={t('Actors & Directors')} value={summary(prefs.people.map((x: any) => x.name))} left={iconBox(p.orange, 'person.2.fill', '👥')} onPress={() => router.push('/people')} last />
        </Group>
        <SectionFooter>{t('These steer what Discover shows you. Hidden genres never appear in Discover, Trending or Tonight.')}</SectionFooter>

        <SectionHeader>{t('What WannaWatch Learned')}</SectionHeader>
        <Group>
          <Row title={t('You enjoy')} subtitle={learned.likes.length ? learned.likes.map(item => t(item)).join(', ') : t('Still learning…')} />
          <Row title={t('Not your thing')} subtitle={learned.dislikes.length ? learned.dislikes.map(item => t(item)).join(', ') : '—'} last />
        </Group>
        <SectionFooter>{t('Learned from {n} swipes and ratings. Loving or rating a movie teaches more than passing on it.', { n: learned.signals })}</SectionFooter>

        <SectionHeader>{t('Discovery')}</SectionHeader>
        <Group>
          <Row title={t('My Services')} value={servicesLabel} left={iconBox(p.blue, 'play.tv.fill', '▶')} onPress={() => router.push('/services' as any)} />
          <Row title={t('Streaming Region')} value={t(REGIONS[prefs.region as keyof typeof REGIONS] || prefs.region)} left={iconBox(p.green, 'tv.fill', '📺')} onPress={() => router.push('/region')} />
          <Row title={t('Language')} value={prefs.language ? languageName(prefs.language) : t('Automatic')} left={iconBox(p.indigo, 'globe', '🌐')} onPress={() => router.push('/language' as any)} />
          <Row
            title={t('Hide R-Rated Movies')}
            left={iconBox(p.red, 'shield.fill', '🛡')}
            right={<Switch value={hideR} onValueChange={on => { if (on) setRatingMode('max'); setMaxRating(on ? (['G', 'PG'].includes(prefs.maxRating) ? prefs.maxRating : 'PG-13') : null); }} />}
          />
          <Row title={t('Content Rating')} value={ratingLabel()} left={iconBox(p.gray, 'checkmark.shield.fill', '🛡')} onPress={() => router.push('/rating' as any)} last />
        </Group>
        <SectionFooter>{hideR ? t('R, NC-17 and adult movies are hidden from Discover, Search and Tonight.') : t('Adult (18+) content is always hidden. Use Content Rating to show only certain ratings.')}</SectionFooter>

        <SectionHeader> </SectionHeader>
        <Group>
          <Row title={t('Reset Taste Profile')} centered onPress={() => confirm('Reset taste profile?', 'Your watchlist and ratings stay. Movies you passed on can show up again.', 'Reset', resetTaste)} />
          {account ? <Row title={t('Sign Out')} centered destructive onPress={() => confirm('Sign out?', 'Your lists stay on this phone. Sign in again any time to sync.', 'Sign Out', signOutAccount)} /> : null}
          <Row title={t('Erase All Data')} centered destructive last onPress={() => confirm('Erase all data?', 'This removes your watchlist, ratings and preferences from this phone. It can’t be undone.', 'Erase', eraseAll)} />
        </Group>
        <SectionFooter>{t('Movie data and images from TMDB. Streaming availability from JustWatch. This product uses the TMDB API but is not endorsed or certified by TMDB.')}</SectionFooter>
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
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 18, fontWeight: '700' },
  iconBox: { width: 30, height: 30, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
});
