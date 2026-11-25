'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { answerCheck, watchCheck } from '@/lib/engine';
import { Icon, Poster, Stars, usePalette } from '@/lib/ui';
import { t } from '@/lib/i18n';

// "How was it?" for a movie the user left the app to watch a few hours ago. One tap rates it.
export function WatchCheck() {
  const p = usePalette();
  const check = watchCheck();
  if (!check) return null;
  const { movie } = check;
  const rateIt = (n: number) => { Haptics.selectionAsync(); answerCheck(movie, n); };
  return (
    <View style={[styles.card, { backgroundColor: p.cell }]} accessibilityLabel={t('How was {title}?', { title: movie.title })}>
      <Poster movie={movie} size="w154" style={styles.poster} />
      <View style={styles.body}>
        <Text style={[styles.title, { color: p.label }]} numberOfLines={1}>{t('How was {title}?', { title: movie.title })}</Text>
        <Stars value={null} onChange={rateIt} size={30} />
        <Pressable onPress={() => answerCheck(movie, 'not-yet')} hitSlop={6}>
          <Text style={[styles.link, { color: p.tint }]}>{t('I didn’t watch it')}</Text>
        </Pressable>
      </View>
      <Pressable onPress={() => answerCheck(movie, 'later')} style={[styles.close, { backgroundColor: p.fill }]} hitSlop={8} accessibilityLabel={t('Ask me later')}>
        <Icon name="xmark" fallback="✕" size={11} color={p.label2} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginTop: 4, marginBottom: 4, padding: 10, paddingRight: 40, borderRadius: 14, borderCurve: 'continuous' },
  poster: { width: 44, height: 66, borderRadius: 6 },
  body: { flex: 1, gap: 3, alignItems: 'flex-start' },
  title: { fontSize: 15, fontWeight: '600', letterSpacing: -0.25 },
  link: { fontSize: 13 },
  close: { position: 'absolute', top: 10, right: 10, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
