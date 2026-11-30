'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { router } from 'expo-router';
import { ScrollView, Text } from 'react-native';

import { setRegion, useEngine } from '@/lib/engine';
import { Group, Row, SectionFooter, SectionHeader, usePalette } from '@/lib/ui';
import { REGIONS } from '../../../src/constants.js';
import { t } from '@/lib/i18n';

export default function RegionScreen() {
  const state = useEngine();
  const p = usePalette();
  const entries = Object.entries(REGIONS);
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: p.bg }} contentContainerStyle={{ paddingBottom: 32 }}>
      <SectionHeader>{t('Where you watch')}</SectionHeader>
      <Group>
        {entries.map(([code, name], i) => (
          <Row key={code} title={name} last={i === entries.length - 1}
            right={<Text style={{ color: p.tint, fontSize: 18, width: 20 }}>{state.prefs.region === code ? '✓' : ''}</Text>}
            onPress={() => { setRegion(code); router.back(); }} />
        ))}
      </Group>
      <SectionFooter>{t('Where-to-watch results and streaming badges use this country.')}</SectionFooter>
    </ScrollView>
  );
}
