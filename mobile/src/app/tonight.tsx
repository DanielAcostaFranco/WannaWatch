'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import Slider from '@react-native-community/slider';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { computeTonight, getState, initialTonightOptions, rememberTonightOptions, shortServiceName, skipTonightPicks, useEngine, watchOn, type TonightOptions, type TonightPick } from '@/lib/engine';
import { Button, genreList, Poster, usePalette } from '@/lib/ui';
import { formatLength, LENGTH_ANY, MOODS, TONIGHT_COMPANY, TONIGHT_LENGTH } from '../../../src/constants.js';
import { reasonFor } from '../../../src/views/common.js';
import { t } from '@/lib/i18n';

const RANKS = ['Best match', 'Also great', 'Something different'];

function OptionChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable onPress={onPress} accessibilityState={{ selected: on }} style={[styles.chip, { backgroundColor: on ? p.tint : p.cell, borderColor: on ? p.tint : p.separator }]}>
      <Text style={[styles.chipText, { color: on ? '#fff' : p.label }]}>{label}</Text>
    </Pressable>
  );
}

export default function TonightScreen() {
  const state = useEngine();
  const p = usePalette();
  const [options, setOptions] = useState<TonightOptions>(initialTonightOptions);
  const [round, setRound] = useState(0);
  // The label follows the finger; picks refresh when the slider is released.
  const [dragMinutes, setDragMinutes] = useState<number | null>(null);
  const [result, setResult] = useState<{ key: string; picks: TonightPick[]; error: string } | null>(null);
  const key = `${options.mood}|${options.maxMinutes}|${options.company}|${round}`;
  const loading = result?.key !== key;

  useEffect(() => {
    let live = true;
    computeTonight(options)
      .then(picks => { if (live) setResult({ key, picks, error: '' }); })
      .catch((e: any) => { if (live) setResult({ key, picks: [], error: e?.message || t('Couldn’t pick movies.') }); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (group: 'mood' | 'company', value: string) => {
    const next = { ...options, [group]: options[group] === value ? null : value } as TonightOptions;
    setOptions(next);
    rememberTonightOptions(next);
  };
  const setLength = (value: number) => {
    setDragMinutes(null);
    setOptions({ ...options, maxMinutes: value >= LENGTH_ANY ? null : value });
  };
  const shownMinutes = dragMinutes ?? options.maxMinutes;
  const more = () => { if (result) skipTonightPicks(result.picks); setRound(n => n + 1); };
  const picks = result?.key === key ? result.picks : [];
  const noServices = !state.prefs.services.length && !state.prefs.includeFree;

  return (
    <ScrollView style={{ backgroundColor: p.elevated }} contentContainerStyle={styles.content}>
      <Text style={[styles.eyebrow, { color: p.tint }]}>✦ {t('Tonight').toUpperCase()}</Text>
      <Text style={[styles.title, { color: p.label }]}>{t('Here’s what to watch')}</Text>
      <Text style={[styles.subtitle, { color: p.label2 }]}>{t('Three picks for you. Tap a chip to fine-tune, or just pick one.')}</Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow} style={styles.chipScroll}>
        {Object.entries(MOODS).map(([value, mood]) => <OptionChip key={value} label={t(mood.label)} on={options.mood === value} onPress={() => choose('mood', value)} />)}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow} style={styles.chipScroll}>
        {Object.entries(TONIGHT_COMPANY).map(([value, company]) => <OptionChip key={value} label={t(company.label)} on={options.company === value} onPress={() => choose('company', value)} />)}
      </ScrollView>

      <View style={[styles.lengthBox, { backgroundColor: p.cell }]}>
        <View style={styles.lengthHead}>
          <Text style={{ color: p.label2, fontSize: 15 }}>{t('Length')}</Text>
          <Text style={{ color: p.label, fontSize: 15, fontWeight: '600' }}>{formatLength(shownMinutes)}</Text>
        </View>
        <Slider
          style={{ height: 36 }}
          minimumValue={TONIGHT_LENGTH.min}
          maximumValue={LENGTH_ANY}
          step={TONIGHT_LENGTH.step}
          value={options.maxMinutes ?? LENGTH_ANY}
          minimumTrackTintColor={p.tint}
          maximumTrackTintColor={p.fill}
          onValueChange={setDragMinutes}
          onSlidingComplete={setLength}
          accessibilityLabel={t('Maximum length')}
        />
        <View style={styles.lengthHead}>
          <Text style={{ color: p.label2, fontSize: 12 }}>{t('Shorter')}</Text>
          <Text style={{ color: p.label2, fontSize: 12 }}>{t('Any length')}</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator /><Text style={{ color: p.label2, marginTop: 8 }}>{t('Finding the best fits…')}</Text></View>
      ) : result?.error ? (
        <Text style={[styles.empty, { color: p.label2 }]}>{result.error}</Text>
      ) : !picks.length ? (
        <Text style={[styles.empty, { color: p.label2 }]}>{t('No picks for that combo. Try another chip, or swipe a few more movies so we learn your taste.')}</Text>
      ) : (
        <>
          {picks.map((pick, index) => {
            const provider = pick.where.mine || pick.where.free || pick.movie.details?.providers?.stream?.[0];
            const reasons = [...pick.reasons, reasonFor(pick.movie, getState())].filter(Boolean).slice(0, 4);
            return (
              <View key={pick.movie.id} style={[styles.pick, { backgroundColor: p.cell }]}>
                <Pressable style={styles.pickMain} onPress={() => router.push(`/movie/${pick.movie.id}` as any)} accessibilityLabel={pick.movie.title}>
                  <Poster movie={pick.movie} style={styles.poster} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rank, { color: p.tint }]}>{RANKS[index] ? t(RANKS[index]) : ''}</Text>
                    <Text style={[styles.pickTitle, { color: p.label }]} numberOfLines={2}>{pick.movie.title}</Text>
                    <Text style={{ color: p.label2, fontSize: 13 }} numberOfLines={1}>{[pick.movie.year, genreList(pick.movie.genres)].filter(Boolean).join(' · ')}</Text>
                    <View style={styles.reasons}>
                      {reasons.map((reason, i) => (
                        <Text key={reason} style={[styles.reason, { backgroundColor: i === 0 ? p.tintSoft : p.fill, color: i === 0 ? p.tint : p.label }]}>{t(reason)}</Text>
                      ))}
                    </View>
                  </View>
                </Pressable>
                {provider ? (
                  <Pressable onPress={() => watchOn(pick.movie, provider.url)} style={[styles.watch, { backgroundColor: p.tint }]}>
                    {provider.logo ? <Image source={{ uri: provider.logo }} style={styles.watchLogo} /> : null}
                    <Text style={styles.watchText}>{t('Watch on {service}', { service: shortServiceName(provider.name) })}</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
          <Button kind="gray" title={`↻ ${t('Show 3 More')}`} onPress={more} style={{ marginTop: 4 }} />
        </>
      )}

      {noServices ? (
        <Pressable onPress={() => { router.back(); router.push('/services' as any); }} style={[styles.hint, { backgroundColor: p.tintSoft }]}>
          <Text style={{ color: p.label, flex: 1, fontSize: 14, lineHeight: 19 }}>{t('Tell us which streaming services you have, and picks will favor what you can watch right now.')}</Text>
          <Text style={{ color: p.label3, fontSize: 22 }}>›</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingTop: 20, paddingBottom: 40, gap: 12 },
  eyebrow: { fontSize: 13, fontWeight: '700', letterSpacing: 0.3 },
  title: { fontSize: 28, fontWeight: '800', marginTop: -6 },
  subtitle: { fontSize: 15, lineHeight: 20, marginTop: -6 },
  chipScroll: { marginHorizontal: -16, flexGrow: 0 },
  chipRow: { gap: 8, paddingHorizontal: 16 },
  chip: { minHeight: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '500' },
  center: { alignItems: 'center', padding: 32 },
  empty: { textAlign: 'center', padding: 24, fontSize: 15, lineHeight: 21 },
  pick: { borderRadius: 16, padding: 12, gap: 10 },
  pickMain: { flexDirection: 'row', gap: 12 },
  poster: { width: 84, height: 126, borderRadius: 10 },
  rank: { fontSize: 12, fontWeight: '700', letterSpacing: 0.3, textTransform: 'uppercase' },
  pickTitle: { fontSize: 19, fontWeight: '700', marginTop: 2, marginBottom: 2 },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 6 },
  reason: { fontSize: 12, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, overflow: 'hidden' },
  watch: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, borderRadius: 12 },
  watchLogo: { width: 22, height: 22, borderRadius: 5 },
  watchText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  lengthBox: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  lengthHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 14 },
});
