'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  cancelGroupInvite, inviteFriend, leaveWatchGroup, markMatchesSeen, matchesFor, refreshTogether, togetherState, useEngine, validEmail,
} from '@/lib/engine';
import { t } from '@/lib/i18n';
import { shareInvite } from '@/lib/share-invite';
import { Button, genreList, Group, Poster, Row, SectionFooter, SectionHeader, usePalette } from '@/lib/ui';

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useEngine();
  const p = usePalette();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const together = togetherState();
  const group = together.groups.find(item => item.id === id);

  useEffect(() => { if (!group && !together.loading) refreshTogether(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (group) markMatchesSeen(); });

  if (!group) {
    return <View style={[styles.center, { backgroundColor: p.bg }]}><Text style={{ color: p.label2 }}>{together.loading ? t('Loading…') : t('This group isn’t available.')}</Text></View>;
  }

  const matches = matchesFor(group);
  const invite = async () => {
    const clean = email.trim().toLowerCase();
    if (!validEmail(clean)) { setError(t('Enter a valid email address.')); return; }
    setBusy(true); setError('');
    try { await inviteFriend(group.id, clean); setEmail(''); shareInvite(group.name, clean); }
    catch (e: any) { setError(e?.message || t('Something went wrong. Try again.')); }
    finally { setBusy(false); }
  };
  const leave = () => {
    const go = async () => { await leaveWatchGroup(group.id); router.back(); };
    if (Platform.OS === 'web') { go(); return; }
    Alert.alert(t('Leave “{group}”?', { group: group.name }), t('Your friends in this group won’t see your watchlist anymore.'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Leave'), style: 'destructive', onPress: go },
    ]);
  };
  const who = (people: string[], everyone: boolean) => everyone ? t('Everyone wants to watch it') : t('You and {names}', { names: people.join(', ') });

  return (
    <>
      <Stack.Screen options={{ title: group.name }} />
      {/* "automatic" keeps the content below the (see-through) title bar; the keyboard insets replace KeyboardAvoidingView. */}
      <ScrollView contentInsetAdjustmentBehavior="never" style={{ flex: 1, backgroundColor: p.bg }}
        contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <SectionHeader>{t('Matches')}</SectionHeader>
        {matches.length ? (
          <Group>
            {matches.map((match, i) => (
              <Row key={match.key} title={match.movie.title} last={i === matches.length - 1}
                subtitle={
                  <View>
                    <Text style={[styles.sub, { color: match.everyone ? p.green : p.label2, fontWeight: match.everyone ? '600' : '400' }]} numberOfLines={1}>{who(match.people, match.everyone)}</Text>
                    <Text style={[styles.sub, { color: p.label2 }]} numberOfLines={1}>{[match.movie.year, genreList(match.movie.genres)].filter(Boolean).join(' · ')}</Text>
                  </View>
                }
                left={<Poster movie={match.movie} size="w154" style={styles.thumb} />}
                value={match.total > 2 ? `${match.count}/${match.total}` : undefined}
                onPress={() => router.push(`/movie/${match.movie.id}` as any)} />
            ))}
          </Group>
        ) : (
          <Group><Row title={t('No matches yet')} subtitle={t('Save movies in Discover. When a friend saves the same one, it shows up here.')} last /></Group>
        )}

        <SectionHeader>{t('People')}</SectionHeader>
        <Group>
          {group.members.map((member, i) => (
            <Row key={member.id} title={member.me ? t('{name} (you)', { name: member.name }) : member.name} subtitle={member.email}
              last={i === group.members.length - 1 && !group.pending.length} />
          ))}
          {group.pending.map((item, i) => (
            <Row key={item.id} title={item.email} subtitle={t('Invited · hasn’t joined yet')} last={i === group.pending.length - 1}
              right={<Pressable onPress={() => cancelGroupInvite(item.id)} hitSlop={8}><Text style={{ color: p.red, fontSize: 15 }}>{t('Cancel')}</Text></Pressable>} />
          ))}
        </Group>

        <SectionHeader>{t('Invite by email')}</SectionHeader>
        <View style={styles.addRow}>
          <TextInput value={email} onChangeText={setEmail} placeholder={t('friend@email.com')} placeholderTextColor={p.label3}
            style={[styles.input, { backgroundColor: p.cell, color: p.label }]} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} returnKeyType="send" onSubmitEditing={invite} />
          <Button kind="tinted" title={busy ? '…' : t('Invite')} onPress={invite} disabled={busy || !email.trim()} />
        </View>
        {error ? <SectionFooter>{error}</SectionFooter> : <SectionFooter>{t('They join by signing in to WannaWatch with that email.')}</SectionFooter>}

        <View style={{ height: 28 }} />
        <Group><Row title={t('Leave Group')} destructive centered last onPress={leave} /></Group>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sub: { fontSize: 13, marginTop: 1 },
  thumb: { width: 46, height: 69, borderRadius: 6 },
  addRow: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 16 },
  input: { flex: 1, minHeight: 48, borderRadius: 12, paddingHorizontal: 16, fontSize: 17 },
});
