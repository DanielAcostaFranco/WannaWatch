'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { ScrollView, StyleSheet, View } from 'react-native';

import { genreStatus, setGenreMode, toggleGenre, useEngine } from '@/lib/engine';
import { Chip, SectionFooter, SectionHeader, Segmented, usePalette } from '@/lib/ui';
import { GENRES, LIMITS } from '../../../src/constants.js';
import { t } from '@/lib/i18n';

export default function GenresScreen() {
  const state = useEngine();
  const p = usePalette();
  const selected: string[] = state.prefs.genres;
  const only = state.prefs.genreMode === 'only';
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: p.bg }} contentContainerStyle={{ paddingTop: 16, paddingBottom: 32 }}>
      <Segmented options={[['prefer', 'Prefer These'], ['only', 'Only These']] as const} value={state.prefs.genreMode} onChange={setGenreMode} />
      <SectionHeader>{`${t('Favorites')} · ${selected.length}/${LIMITS.genres}`}</SectionHeader>
      <View style={styles.chips}>
        {Object.values(GENRES).sort().map(genre => (
          <Chip key={genre} label={genreStatus(genre) === 'hidden' ? `${genre} (hidden)` : genre} on={selected.includes(genre)} onPress={() => toggleGenre(genre)} />
        ))}
      </View>
      <SectionFooter>{only ? 'Discover only shows movies in these genres.' : 'Discover mixes in more of these, plus everything else you haven’t hidden.'}</SectionFooter>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 },
});
