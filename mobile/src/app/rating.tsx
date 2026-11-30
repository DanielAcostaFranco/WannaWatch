'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { ScrollView, Text } from 'react-native';

import { setMaxRating, setRatingMode, useEngine } from '@/lib/engine';
import { Group, Row, SectionFooter, SectionHeader, Segmented, usePalette } from '@/lib/ui';
import { MAX_RATINGS } from '../../../src/constants.js';
import { t } from '@/lib/i18n';

export default function RatingScreen() {
  const state = useEngine();
  const p = usePalette();
  const only = state.prefs.ratingMode === 'only';
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: p.bg }} contentContainerStyle={{ paddingTop: 16, paddingBottom: 32 }}>
      <Segmented options={[['max', 'Up To'], ['only', 'Only']] as const} value={state.prefs.ratingMode} onChange={setRatingMode} />
      <SectionHeader>{t('US rating')}</SectionHeader>
      <Group>
        {MAX_RATINGS.map((item, i) => (
          <Row
            key={item.label}
            title={item.value ? (only ? t('{rating} only', { rating: item.label }) : t('Up to {rating}', { rating: item.label })) : item.label}
            subtitle={item.detail}
            last={i === MAX_RATINGS.length - 1}
            right={<Text style={{ color: p.tint, fontSize: 18, width: 20 }}>{state.prefs.maxRating === item.value ? '✓' : ''}</Text>}
            onPress={() => setMaxRating(item.value)}
          />
        ))}
      </Group>
      <SectionFooter>{`${only ? t('Shows only movies with exactly this US rating.') : t('Shows movies with this US rating and everything below it.')} ${t('Movies without a US rating are hidden when a rating is chosen.')}`}</SectionFooter>
    </ScrollView>
  );
}
