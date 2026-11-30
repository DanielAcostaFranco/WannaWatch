'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { findPeople, togglePerson, useEngine } from '@/lib/engine';
import { Group, Row, SectionFooter, SectionHeader, usePalette } from '@/lib/ui';
import { LIMITS } from '../../../src/constants.js';
import { imageUrl } from '../../../src/tmdb.js';
import { t } from '@/lib/i18n';

export default function PeopleScreen() {
  const state = useEngine();
  const p = usePalette();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ q: string; items: any[] } | null>(null);
  const people: any[] = state.prefs.people;
  const selected = new Set(people.map(x => x.id));

  const q = query.trim();
  const results = q.length >= 2 && found?.q === q ? found.items : null;
  const loading = q.length >= 2 && found?.q !== q;

  useEffect(() => {
    if (q.length < 2) return;
    let live = true;
    const t = setTimeout(() => {
      findPeople(q).then((items: any[]) => { if (live) setFound({ q, items }); }).catch(() => { if (live) setFound({ q, items: [] }); });
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [q]);

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: p.bg }} contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <View style={[styles.field, { backgroundColor: p.fill }]}>
        <Text style={{ color: p.label2 }}>⌕</Text>
        <TextInput value={query} onChangeText={setQuery} placeholder={t('Search actors or directors')} placeholderTextColor={p.label2} style={[styles.input, { color: p.label }]} autoCorrect={false} clearButtonMode="while-editing" />
      </View>
      {loading ? <ActivityIndicator style={{ marginTop: 16 }} /> : null}
      {results ? (
        results.length ? (
          <Group>
            {results.map((person, i) => (
              <Row key={person.id} title={person.name} subtitle={person.role} last={i === results.length - 1}
                left={person.photo ? <Image source={{ uri: imageUrl(person.photo, 'w92') }} style={styles.photo} /> : <View style={[styles.photo, { backgroundColor: p.fill }]} />}
                right={<Text style={{ color: p.tint, fontSize: 20 }}>{selected.has(person.id) ? '✓' : '＋'}</Text>}
                onPress={() => togglePerson({ id: person.id, name: person.name, role: person.role })} />
            ))}
          </Group>
        ) : <SectionFooter>{t('No actors or directors found.')}</SectionFooter>
      ) : null}

      <SectionHeader>{`${t('Your Favorites')} · ${people.length}/${LIMITS.people}`}</SectionHeader>
      <Group>
        {people.length ? people.map((person, i) => (
          <Row key={person.id ?? person.name} title={person.name} subtitle={person.role} last={i === people.length - 1}
            right={<Pressable onPress={() => togglePerson(person)} hitSlop={8} accessibilityLabel={t('Remove {name}', { name: person.name })}><Text style={{ color: p.red, fontSize: 15 }}>{t('Remove')}</Text></Pressable>} />
        )) : <Row title={t('Search above to add people whose movies you love.')} titleStyle={{ fontSize: 14, color: p.label2 }} last />}
      </Group>
      <SectionFooter>{t('Discover mixes in more films with these people.')}</SectionFooter>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, borderRadius: 10, margin: 16, paddingHorizontal: 8 },
  input: { flex: 1, fontSize: 17, height: '100%' },
  photo: { width: 36, height: 36, borderRadius: 18 },
});
