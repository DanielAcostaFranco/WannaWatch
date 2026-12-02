// Parents guide on the movie sheet: one compact row of five tiles (profanity, drugs, violence, nudity,
// sensitive themes). Each tile's icon lights up in a color for its level from 0 (none) to 10 (very strong):
// green with a check for none, then yellow, orange and red. Tapping a tile explains what it covers.
// The levels are AI estimates, and the footer says so.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { parentsGuideFor } from '@/lib/engine';
import { t } from '@/lib/i18n';
import { Icon, SectionFooter, SectionHeader, usePalette } from '@/lib/ui';

const TILES = [
  { key: 'language', label: 'Profanity', icon: 'exclamationmark.bubble.fill', fallback: '!', about: 'Swearing, insults and crude language.' },
  { key: 'drugs', label: 'Drugs', icon: 'pills.fill', fallback: '℞', about: 'Drinking, smoking and drug use, shown or talked about.' },
  { key: 'violence', label: 'Violence', icon: 'drop.fill', fallback: '●', about: 'Fights, weapons, injuries and blood.' },
  { key: 'sex', label: 'Nudity', icon: 'heart.fill', fallback: '♥', about: 'Nudity, making out and sex scenes.' },
  { key: 'themes', label: 'Themes', icon: 'exclamationmark.triangle.fill', fallback: '▲', about: 'Heavy subjects like death, abuse, suicide, war or racism, and scary or upsetting scenes.' },
] as const;

const levelWord = (level: number) => (level === 0 ? 'None' : level <= 3 ? 'Mild' : level <= 6 ? 'Moderate' : level <= 8 ? 'Strong' : 'Very strong');

export function ParentsGuide({ movieId }: { movieId: number }) {
  const p = usePalette();
  const [open, setOpen] = useState<string | null>(null);
  const guide = parentsGuideFor(movieId);
  if (!guide) return null;
  const colorFor = (level: number) => (level === 0 ? p.green : level <= 3 ? '#e6b800' : level <= 6 ? p.orange : p.red);
  const selected = TILES.find(tile => tile.key === open);
  return (
    <>
      <SectionHeader>{t('Parents Guide')}</SectionHeader>
      <View style={styles.row}>
        {TILES.map(tile => {
          const level = guide[tile.key];
          const color = colorFor(level);
          const on = open === tile.key;
          return (
            <Pressable key={tile.key} onPress={() => setOpen(on ? null : tile.key)} accessibilityRole="button" accessibilityState={{ expanded: on }}
              accessibilityLabel={`${t(tile.label)}: ${t(levelWord(level))}, ${level} / 10`}
              style={({ pressed }) => [styles.tile, { backgroundColor: on ? p.fill : 'transparent', opacity: pressed ? 0.6 : 1 }]}>
              <View style={[styles.badge, { backgroundColor: color + '22' }]}>
                <Icon name={level === 0 ? 'checkmark' : tile.icon} fallback={level === 0 ? '✓' : tile.fallback} size={18} color={color} />
              </View>
              <Text style={[styles.level, { color: level === 0 ? p.green : p.label }]}>{level}</Text>
              <Text style={[styles.label, { color: p.label2 }]} numberOfLines={1} adjustsFontSizeToFit>{t(tile.label)}</Text>
            </Pressable>
          );
        })}
      </View>
      {selected ? (
        <View style={[styles.detail, { backgroundColor: p.fill }]}>
          <Text style={[styles.detailTitle, { color: p.label }]}>
            {t(selected.label)} · <Text style={{ color: colorFor(guide[selected.key]) }}>{t(levelWord(guide[selected.key]))} ({guide[selected.key]}/10)</Text>
          </Text>
          <Text style={[styles.detailText, { color: p.label2 }]}>{t(selected.about)}</Text>
        </View>
      ) : null}
      <SectionFooter>{t('Scale 0–10 · AI estimate. Tap an icon to see what it covers.')}</SectionFooter>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6, marginHorizontal: 16 },
  tile: { flex: 1, alignItems: 'center', paddingVertical: 8, paddingHorizontal: 2, borderRadius: 12, gap: 4 },
  badge: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  level: { fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  label: { fontSize: 11, fontWeight: '500' },
  detail: { marginHorizontal: 16, marginTop: 8, padding: 12, borderRadius: 12, gap: 4 },
  detailTitle: { fontSize: 15, fontWeight: '600' },
  detailText: { fontSize: 14, lineHeight: 19 },
});
