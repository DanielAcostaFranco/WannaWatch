import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { usePalette } from '@/lib/ui';

// Web preview only: a bottom tab bar that mimics the iOS one.
export default function AppTabs() {
  const p = usePalette();
  return (
    <Tabs>
      <TabSlot style={{ flex: 1 }} />
      <TabList asChild>
        <View style={StyleSheet.flatten([styles.bar, { backgroundColor: p.elevated, borderTopColor: p.separator }])}>
          <TabTrigger name="index" href="/" asChild><TabButton glyph="✦">Discover</TabButton></TabTrigger>
          <TabTrigger name="search" href="/search" asChild><TabButton glyph="⌕">Search</TabButton></TabTrigger>
          <TabTrigger name="watchlist" href="/watchlist" asChild><TabButton glyph="⌑">Watchlist</TabButton></TabTrigger>
          <TabTrigger name="profile" href="/profile" asChild><TabButton glyph="◯">Profile</TabButton></TabTrigger>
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
