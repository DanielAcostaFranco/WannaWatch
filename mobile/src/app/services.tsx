'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Switch, Text, View } from 'react-native';

import { loadProviders, setServiceOption, toggleMyService, useEngine, type Provider } from '@/lib/engine';
import { Group, Row, SectionFooter, SectionHeader, usePalette } from '@/lib/ui';
import { REGIONS } from '../../../src/constants.js';
import { t } from '@/lib/i18n';

export default function ServicesScreen() {
  const state = useEngine();
  const p = usePalette();
  const region: string = state.prefs.region;
  const [list, setList] = useState<{ region: string; items: Provider[]; error: string } | null>(null);
  const mine = new Set((state.prefs.services as Provider[]).map(service => service.id));

  useEffect(() => {
    let live = true;
    loadProviders()
      .then(items => { if (live) setList({ region, items, error: '' }); })
      .catch((e: any) => { if (live) setList({ region, items: [], error: e?.message || t('Couldn’t load services.') }); });
    return () => { live = false; };
  }, [region]);

  const providers = list?.region === region ? list : null;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: p.bg }} contentContainerStyle={{ paddingBottom: 32 }}>
      <SectionHeader> </SectionHeader>
      <Group>
        <Row title={t('Free movies (with ads)')} subtitle={t('Tubi, Pluto TV, YouTube Free, Plex…')} right={<Switch value={state.prefs.includeFree} onValueChange={on => setServiceOption('includeFree', on)} />} />
        <Row title={t('Only show what I can watch')} subtitle={t('Discover and Tonight stick to these')} right={<Switch value={state.prefs.servicesOnly} onValueChange={on => setServiceOption('servicesOnly', on)} />} last />
      </Group>

      <SectionHeader>{t('Your subscriptions · {n} selected', { n: mine.size })}</SectionHeader>
      {!providers ? (
        <ActivityIndicator style={{ marginTop: 16 }} />
      ) : providers.error ? (
        <SectionFooter>{providers.error}</SectionFooter>
      ) : (
        <Group>
          {providers.items.map((provider, i) => (
            <Row
              key={provider.id}
              title={provider.name}
              last={i === providers.items.length - 1}
              left={provider.logo ? <Image source={{ uri: provider.logo }} style={{ width: 32, height: 32, borderRadius: 7 }} /> : <View style={{ width: 32 }} />}
              right={<Text style={{ color: p.tint, fontSize: 18, width: 20 }}>{mine.has(provider.id) ? '✓' : ''}</Text>}
              onPress={() => toggleMyService(provider)}
            />
          ))}
        </Group>
      )}
      <SectionFooter>{t('Services available in {region}. Availability from JustWatch via TMDB.', { region: t(REGIONS[region as keyof typeof REGIONS] || region) })}</SectionFooter>
    </ScrollView>
  );
}
