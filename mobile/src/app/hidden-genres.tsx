'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { ScrollView, StyleSheet, View } from 'react-native';

import { genreStatus, toggleHiddenGenre, useEngine } from '@/lib/engine';
import { Chip, SectionFooter, SectionHeader, usePalette } from '@/lib/ui';
import { GENRES, LIMITS } from '../../../src/constants.js';
import { t } from '@/lib/i18n';

export default function HiddenGenresScreen() {
  const state = useEngine();
  const p = usePalette();
  const hidden: string[] = state.prefs.excludedGenres;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: p.bg }} contentContainerStyle={{ paddingBottom: 32 }}>
      <SectionHeader>{`${t('Never show')} · ${hidden.length}/${LIMITS.excludedGenres}`}</SectionHeader>
      <View style={styles.chips}>
        {Object.values(GENRES).sort().map(genre => (
          <Chip key={genre} label={genreStatus(genre) === 'favorite' ? `${genre} (favorite)` : genre} on={hidden.includes(genre)} onPress={() => toggleHiddenGenre(genre)} />
        ))}
      </View>
      <SectionFooter>{t('Movies with any of these genres won’t appear in Discover, Trending or Tonight.')}</SectionFooter>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 },
});
