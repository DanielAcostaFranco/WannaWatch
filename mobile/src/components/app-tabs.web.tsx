'use no memo'; // Re-renders when the language changes (engine state).

import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useEngine } from '@/lib/engine';
import { usePalette } from '@/lib/ui';
import { t } from '@/lib/i18n';

// Clears the iPhone's home indicator when the site is installed on the home screen (0 elsewhere).
const HOME_INDICATOR = 'max(6px, env(safe-area-inset-bottom))' as unknown as number;

// Web version: a bottom tab bar that mimics the iOS one.
export default function AppTabs() {
  useEngine();
  const p = usePalette();
  return (
    <Tabs>
      <TabSlot style={{ flex: 1 }} />
      <TabList asChild>
        <View style={StyleSheet.flatten([styles.bar, { backgroundColor: p.elevated, borderTopColor: p.separator, paddingBottom: HOME_INDICATOR }])}>
          <TabTrigger name="index" href="/" asChild><TabButton glyph="✦">{t('Discover')}</TabButton></TabTrigger>
          <TabTrigger name="search" href="/search" asChild><TabButton glyph="⌕">{t('Search')}</TabButton></TabTrigger>
          <TabTrigger name="watchlist" href="/watchlist" asChild><TabButton glyph="⌑">{t('Watchlist')}</TabButton></TabTrigger>
          <TabTrigger name="together" href={"/together" as any} asChild><TabButton glyph="⚭">{t('Together')}</TabButton></TabTrigger>
          <TabTrigger name="profile" href="/profile" asChild><TabButton glyph="◯">{t('Profile')}</TabButton></TabTrigger>
        </View>
      </TabList>
    </Tabs>
  );
}

function TabButton({ children, isFocused, glyph, ref: _ref, ...props }: TabTriggerSlotProps & { glyph: string }) {
  const p = usePalette();
  const color = isFocused ? p.tint : p.gray;
  return (
    <Pressable {...props} style={styles.tab}>
      <Text style={{ color, fontSize: 20 }}>{glyph}</Text>
      <Text style={{ color, fontSize: 10, fontWeight: '500' }}>{children}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', justifyContent: 'space-around', borderTopWidth: StyleSheet.hairlineWidth, paddingBottom: 6 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 6, gap: 2 },
});
