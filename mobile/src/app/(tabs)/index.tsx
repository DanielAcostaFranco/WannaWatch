'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
// This SafeAreaView knows about the native tab bar, so the deck stops above it instead of running underneath.
import { SafeAreaView } from 'react-native-screens/experimental';

import { DeckArea } from '@/components/deck-area';
import { WatchCheck } from '@/components/watch-check';
import { canUndo, undo, useEngine } from '@/lib/engine';
import { Icon, LargeTitle, usePalette } from '@/lib/ui';
import { t } from '@/lib/i18n';

export default function DiscoverScreen() {
  useEngine(); // re-render when the deck or undo stack changes
  const p = usePalette();
  const tonight = () => router.push('/tonight' as any);
  const doUndo = () => { undo(); };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: p.bg }]} edges={{ top: true, bottom: true }}>
      <LargeTitle right={
        <View style={styles.headerActions}>
          <Pressable onPress={doUndo} disabled={!canUndo()} style={[styles.iconButton, { backgroundColor: p.fill, opacity: canUndo() ? 1 : 0.4 }]} accessibilityLabel={t('Undo last swipe')}>
            <Icon name="arrow.uturn.backward" fallback="↺" size={18} color={p.tint} />
          </Pressable>
          <Pressable onPress={tonight} style={[styles.tonight, { backgroundColor: p.tint }]} accessibilityLabel={t('What to watch tonight')}>
            <Icon name="wand.and.stars" fallback="✦" size={16} color="#fff" />
            <Text style={styles.tonightText}>{t('Tonight')}</Text>
          </Pressable>
        </View>
      }>{t('Discover')}</LargeTitle>
      <WatchCheck />
      <DeckArea />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  tonight: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 18 },
  tonightText: { color: '#fff', fontSize: 15, fontWeight: '600' },
});
