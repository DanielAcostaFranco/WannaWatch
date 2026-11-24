'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DeckArea } from '@/components/deck-area';
import { finishOnboarding, setOnboardingStep, toggleGenre, useEngine } from '@/lib/engine';
import { Button, Chip, usePalette } from '@/lib/ui';
import { CALIBRATION_TARGET, GENRES, LIMITS } from '../../../src/constants.js';

// Full-screen first-run flow (no tab bar). The root layout swaps to the tabs once onboarding is done.
function GenreStep() {
  const state = useEngine();
  const p = usePalette();
  const selected: string[] = state.prefs.genres;
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: p.bg }]} edges={['top', 'bottom']}>
      <ScrollView style={styles.fill} contentContainerStyle={styles.scroll}>
        <Text style={[styles.eyebrow, { color: p.tint }]}>WELCOME TO WANNAWATCH</Text>
        <Text style={[styles.title, { color: p.label }]}>What do you love to watch?</Text>
        <Text style={[styles.body, { color: p.label2 }]}>Pick up to {LIMITS.genres} genres. Then rate a few movies and your feed is ready.</Text>
        <View style={styles.chips}>
          {Object.values(GENRES).sort().map(genre => (
            <Chip key={genre} label={genre} on={selected.includes(genre)} onPress={() => toggleGenre(genre)} />
          ))}
        </View>
      </ScrollView>
      <View style={[styles.footer, { borderTopColor: p.separator }]}>
        <Button title={selected.length ? `Continue with ${selected.length}` : 'Continue'} onPress={() => setOnboardingStep('calibrate')} />
      </View>
    </SafeAreaView>
  );
}

function CalibrateStep() {
  const state = useEngine();
  const p = usePalette();
  const done = Math.min(state.calibrated, CALIBRATION_TARGET);
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: p.bg }]} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <Pressable onPress={() => setOnboardingStep('genres')} hitSlop={10}><Text style={[styles.link, { color: p.tint }]}>‹ Back</Text></Pressable>
        <Pressable onPress={finishOnboarding} hitSlop={10}><Text style={[styles.link, { color: p.tint }]}>Skip</Text></Pressable>
      </View>
      <View style={styles.calibrateHead}>
        <Text style={[styles.eyebrow, { color: p.tint }]}>{done} OF {CALIBRATION_TARGET}</Text>
        <Text style={[styles.calibrateTitle, { color: p.label }]}>Rate a few movies</Text>
        <Text style={[styles.body, { color: p.label2, marginTop: 4 }]}>→ watchlist · ← pass · ↑ loved it · ↓ not for me</Text>
        <View style={[styles.progress, { backgroundColor: p.fill }]}>
          <View style={[styles.progressFill, { backgroundColor: p.tint, width: `${(done / CALIBRATION_TARGET) * 100}%` }]} />
        </View>
      </View>
      <DeckArea onboarding />
    </SafeAreaView>
  );
}

export default function OnboardingScreen() {
  const state = useEngine();
  return state.onboardingStep === 'calibrate' ? <CalibrateStep /> : <GenreStep />;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 24 },
  eyebrow: { fontSize: 13, fontWeight: '600', letterSpacing: 0.3 },
  title: { fontSize: 32, lineHeight: 36, fontWeight: '700', marginTop: 6 },
  body: { fontSize: 16, lineHeight: 22, marginTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 },
  footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8, borderTopWidth: StyleSheet.hairlineWidth },
  bar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 },
  link: { fontSize: 17 },
  calibrateHead: { paddingHorizontal: 20, paddingBottom: 12 },
  calibrateTitle: { fontSize: 28, fontWeight: '700', marginTop: 2 },
  progress: { height: 4, borderRadius: 2, marginTop: 12, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 2 },
});
