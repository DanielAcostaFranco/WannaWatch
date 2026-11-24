'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { ScrollView, Text } from 'react-native';

import { setMaxRating, setRatingMode, useEngine } from '@/lib/engine';
import { Group, Row, SectionFooter, SectionHeader, Segmented, usePalette } from '@/lib/ui';
import { MAX_RATINGS } from '../../../src/constants.js';

export default function RatingScreen() {
  const state = useEngine();
  const p = usePalette();
  const only = state.prefs.ratingMode === 'only';
  return (
    <ScrollView style={{ backgroundColor: p.bg }} contentContainerStyle={{ paddingTop: 16, paddingBottom: 32 }}>
      <Segmented options={[['max', 'Up To'], ['only', 'Only']] as const} value={state.prefs.ratingMode} onChange={setRatingMode} />
      <SectionHeader>US rating</SectionHeader>
      <Group>
        {MAX_RATINGS.map((item, i) => (
          <Row
            key={item.label}
            title={item.value ? (only ? `${item.label} only` : `Up to ${item.label}`) : item.label}
            subtitle={item.detail}
            last={i === MAX_RATINGS.length - 1}
            right={<Text style={{ color: p.tint, fontSize: 18, width: 20 }}>{state.prefs.maxRating === item.value ? '✓' : ''}</Text>}
            onPress={() => setMaxRating(item.value)}
          />
        ))}
      </Group>
      <SectionFooter>{only ? 'Shows only movies with exactly this rating.' : 'Shows movies with this rating and everything below it.'} Movies without a US rating are hidden when a rating is chosen.</SectionFooter>
    </ScrollView>
  );
}
