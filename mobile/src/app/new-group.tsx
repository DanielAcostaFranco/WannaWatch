'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { newGroup, useEngine, validEmail } from '@/lib/engine';
import { t } from '@/lib/i18n';
import { shareInvite } from '@/lib/share-invite';
import { Button, Group, Row, SectionFooter, SectionHeader, useFocusWhenOpen, usePalette } from '@/lib/ui';

export default function NewGroupScreen() {
  useEngine();
  const p = usePalette();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [emails, setEmails] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const nameField = useFocusWhenOpen();
  const [error, setError] = useState('');

  const add = () => {
    const clean = email.trim().toLowerCase();
    if (!validEmail(clean)) { setError(t('Enter a valid email address.')); return; }
    if (!emails.includes(clean)) setEmails([...emails, clean]);
    setEmail(''); setError('');
  };
  const create = async () => {
    const pending = validEmail(email) && !emails.includes(email.trim().toLowerCase()) ? [...emails, email.trim().toLowerCase()] : emails;
    const groupName = name.trim() || t('Movie Night');
    setBusy(true); setError('');
    try {
      const id = await newGroup(groupName, pending);
      router.replace(`/group/${id}` as any);
      if (pending.length) shareInvite(groupName, pending.join(', '));
    } catch (e: any) { setError(e?.message || t('Something went wrong. Try again.')); } finally { setBusy(false); }
  };
  const input = [styles.input, { backgroundColor: p.cell, color: p.label }];

  return (
    <ScrollView contentInsetAdjustmentBehavior="never" style={{ flex: 1, backgroundColor: p.bg }} contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        <SectionHeader>{t('Group name')}</SectionHeader>
        <TextInput ref={nameField} value={name} onChangeText={setName} placeholder={t('Movie Night')} placeholderTextColor={p.label3} style={input} maxLength={60} returnKeyType="next" />
        <SectionFooter>{t('A couple is just a group of two.')}</SectionFooter>

        <SectionHeader>{t('Invite by email')}</SectionHeader>
        <View style={styles.addRow}>
          <TextInput value={email} onChangeText={setEmail} placeholder={t('friend@email.com')} placeholderTextColor={p.label3} style={[input, { flex: 1, marginHorizontal: 0 }]}
            keyboardType="email-address" autoCapitalize="none" autoCorrect={false} returnKeyType="done" onSubmitEditing={add} />
          <Button kind="tinted" title={t('Add')} onPress={add} disabled={!email.trim()} />
        </View>
        {emails.length ? (
          <Group style={{ marginTop: 12 }}>
            {emails.map((item, i) => (
              <Row key={item} title={item} last={i === emails.length - 1}
                right={<Pressable onPress={() => setEmails(emails.filter(x => x !== item))} hitSlop={8}><Text style={{ color: p.red, fontSize: 15 }}>{t('Remove')}</Text></Pressable>} />
            ))}
          </Group>
        ) : null}
        <SectionFooter>{t('They join by signing in to WannaWatch with that email. You can also invite people later.')}</SectionFooter>

        <View style={{ paddingHorizontal: 16, marginTop: 24, gap: 12 }}>
          <Button title={busy ? t('Creating…') : t('Create Group')} onPress={create} disabled={busy} />
          {busy ? <ActivityIndicator /> : null}
          {error ? <Text style={{ color: p.red, textAlign: 'center' }}>{error}</Text> : null}
        </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 48, borderRadius: 12, paddingHorizontal: 16, fontSize: 17, marginHorizontal: 16 },
  addRow: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 16 },
});
