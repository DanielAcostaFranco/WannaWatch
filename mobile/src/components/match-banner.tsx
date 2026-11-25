'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { currentBanner, dismissBanner, useEngine } from '@/lib/engine';
import { Icon, usePalette } from '@/lib/ui';

// In-app "It's a match!" notice, shown over everything for a few seconds. Tap to open the movie.
export function MatchBanner() {
  useEngine();
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const banner = currentBanner();
  if (!banner) return null;
  const open = () => { dismissBanner(); if (banner.movieId) router.push(`/movie/${banner.movieId}` as any); };
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 100 }]}>
      <Animated.View key={banner.id} entering={FadeInUp} exiting={FadeOutUp} style={[styles.wrap, { top: insets.top + 6 }]}>
        <Pressable onPress={open} style={[styles.card, { backgroundColor: p.elevated, shadowColor: '#000' }]} accessibilityRole="button">
          <View style={[styles.icon, { backgroundColor: p.tint }]}><Icon name="heart.fill" fallback="♥" size={16} color="#fff" /></View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: p.label }]}>{banner.title}</Text>
            <Text style={[styles.body, { color: p.label2 }]} numberOfLines={2}>{banner.body}</Text>
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, borderCurve: 'continuous', shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  icon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 15, fontWeight: '700' },
  body: { fontSize: 14, marginTop: 1 },
});
