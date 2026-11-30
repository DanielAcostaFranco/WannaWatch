'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
// Tab-aware: the bottom inset includes the native tab bar.
import { SafeAreaView } from 'react-native-screens/experimental';

import {
  acceptGroupInvite, accountsEnabled, currentAccount, declineGroupInvite, markMatchesSeen, matchesFor, refreshTogether, togetherState, useEngine, type Invite,
} from '@/lib/engine';
import { t } from '@/lib/i18n';
import { Button, Group, Icon, LargeTitle, Row, SectionFooter, SectionHeader, usePalette } from '@/lib/ui';

export default function TogetherScreen() {
  const state = useEngine();
  const p = usePalette();
  const account = currentAccount();
  const together = togetherState();
  const [busy, setBusy] = useState('');
  const signedIn = Boolean(account);

  useEffect(() => { if (signedIn) refreshTogether(); }, [signedIn]);
  // Opening the tab counts as having seen the current matches (clears the badge).
  useEffect(() => { if (signedIn && together.loaded) markMatchesSeen(); });

  const act = async (id: string, task: () => Promise<void>) => { setBusy(id); try { await task(); } finally { setBusy(''); } };
  const seen = new Set<string>(state.seenMatches || []);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: p.bg }]} edges={{ top: true, bottom: true }}>
      <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={{ paddingBottom: 32 }}
        refreshControl={signedIn ? <RefreshControl refreshing={together.loading && together.loaded} onRefresh={refreshTogether} /> : undefined}>
        <LargeTitle right={signedIn ? <Button kind="tinted" title={t('New Group')} onPress={() => router.push('/new-group' as any)} style={styles.headerButton} /> : null}>Together</LargeTitle>

        {!signedIn ? (
          <View style={styles.intro}>
            <View style={[styles.hero, { backgroundColor: p.tint }]}><Icon name="person.2.fill" fallback="👥" size={34} color="#fff" /></View>
            <Text style={[styles.introTitle, { color: p.label }]}>{t('Find movies you all want to see')}</Text>
            <Text style={[styles.introBody, { color: p.label2 }]}>{t('Make a group with your partner or friends. When you all save the same movie, it’s a match and we’ll let you know.')}</Text>
            {accountsEnabled
              ? <Button title={t('Sign In with Email')} onPress={() => router.push('/signin' as any)} style={{ alignSelf: 'stretch' }} />
              : <Text style={[styles.introBody, { color: p.label2 }]}>{t('Accounts aren’t set up for this app yet.')}</Text>}
          </View>
        ) : (
          <>
            {together.invites.length ? (
              <>
                <SectionHeader>{t('Invitations')}</SectionHeader>
                <Group>
                  {together.invites.map((invite, i) => (
                    <Row key={invite.id} title={invite.groupName} subtitle={inviteDetails(invite)} last={i === together.invites.length - 1}
                      right={
                        <View style={styles.inviteActions}>
                          <Button kind="gray" title={t('Decline')} disabled={Boolean(busy)} onPress={() => act(invite.id, () => declineGroupInvite(invite.id))} style={styles.smallButton} />
                          <Button title={t('Join')} disabled={Boolean(busy)} onPress={() => act(invite.id, () => acceptGroupInvite(invite.id))} style={styles.smallButton} />
                        </View>
                      } />
                  ))}
                </Group>
              </>
            ) : null}

            <SectionHeader>{t('Your Groups')}</SectionHeader>
            {together.groups.length ? (
              <Group>
                {together.groups.map((group, i) => {
                  const matches = matchesFor(group);
                  const fresh = matches.filter(match => !seen.has(match.key)).length;
                  const others = group.members.filter(member => !member.me).map(member => member.name);
                  return (
                    <Row key={group.id} title={group.name} last={i === together.groups.length - 1}
                      subtitle={others.length ? others.join(', ') : t('Waiting for friends to join')}
                      value={matches.length ? (matches.length === 1 ? t('1 match') : t('{n} matches', { n: matches.length })) : undefined}
                      right={fresh ? <View style={[styles.badge, { backgroundColor: p.tint }]}><Text style={styles.badgeText}>{fresh}</Text></View> : undefined}
                      onPress={() => router.push(`/group/${group.id}` as any)} />
                  );
                })}
              </Group>
            ) : (
              <Group>
                <Row title={together.loading ? t('Loading…') : t('No groups yet')} subtitle={together.loading ? undefined : t('Create one and invite friends by email.')} last />
              </Group>
            )}
            {together.error ? <SectionFooter>{together.error}</SectionFooter> : <SectionFooter>{t('Only people in a group can see that group’s watchlists.')}</SectionFooter>}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

// Who sent the invite (name and email, so you can tell who it really is) and how big the group is.
function inviteDetails(invite: Invite) {
  const from = invite.fromEmail
    ? (invite.fromName && invite.fromName !== invite.fromEmail.split('@')[0] ? `${invite.fromName} (${invite.fromEmail})` : invite.fromEmail)
    : '';
  const size = invite.memberCount === 1 ? t('1 person in the group') : invite.memberCount > 1 ? t('{count} people in the group', { count: invite.memberCount }) : '';
  return [from ? t('From {name}', { name: from }) : t('You’re invited to this group'), size].filter(Boolean).join('\n');
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  headerButton: { minHeight: 34, paddingHorizontal: 14, borderRadius: 17 },
  intro: { alignItems: 'center', paddingHorizontal: 28, paddingTop: 40, gap: 14 },
  hero: { width: 72, height: 72, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  introTitle: { fontSize: 24, fontWeight: '700', textAlign: 'center' },
  introBody: { fontSize: 16, lineHeight: 22, textAlign: 'center', marginBottom: 8 },
  inviteActions: { flexDirection: 'row', gap: 8 },
  smallButton: { minHeight: 32, paddingHorizontal: 12, borderRadius: 16 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 13, fontWeight: '700' },
});
