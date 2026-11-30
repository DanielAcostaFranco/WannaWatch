import { Image } from 'expo-image';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, TextInput, type TextStyle, type ViewStyle } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { imageUrl } from '../../../src/tmdb.js';
import { t } from './i18n';

// iOS system colors (light / dark), matching the web app's tokens.
const light = {
  tint: '#e5101d', tintSoft: 'rgba(229,16,29,0.12)', bg: '#f2f2f7', elevated: '#ffffff', cell: '#ffffff', pressed: '#d1d1d6',
  label: '#000000', label2: 'rgba(60,60,67,0.6)', label3: 'rgba(60,60,67,0.3)', separator: 'rgba(60,60,67,0.29)',
  fill: 'rgba(118,118,128,0.12)', segmentOn: '#ffffff',
  green: '#34c759', red: '#ff3b30', pink: '#ff2d55', orange: '#ff9500', blue: '#007aff', purple: '#af52de', indigo: '#5856d6', gray: '#8e8e93',
};
const dark: typeof light = {
  tint: '#ff3b3f', tintSoft: 'rgba(255,59,63,0.2)', bg: '#000000', elevated: '#1c1c1e', cell: '#1c1c1e', pressed: '#3a3a3c',
  label: '#ffffff', label2: 'rgba(235,235,245,0.6)', label3: 'rgba(235,235,245,0.3)', separator: 'rgba(84,84,88,0.6)',
  fill: 'rgba(118,118,128,0.24)', segmentOn: '#636366',
  green: '#30d158', red: '#ff453a', pink: '#ff375f', orange: '#ff9f0a', blue: '#0a84ff', purple: '#bf5af2', indigo: '#5e5ce6', gray: '#98989d',
};
export type Palette = typeof light;
export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}

// Gesture colors from the web app's ghost effect.
export const GESTURE = {
  want: { color: '#64d995', label: 'Watchlist', detail: 'Want to see it', symbol: 'bookmark.fill', glyph: '＋' },
  pass: { color: '#ff4d59', label: 'Pass', detail: 'Not interested', symbol: 'xmark', glyph: '✕' },
  'seen-like': { color: '#ffd166', label: 'Loved It', detail: 'Seen & liked', symbol: 'heart.fill', glyph: '♥' },
  'seen-dislike': { color: '#b7aec8', label: 'Not for Me', detail: 'Seen & disliked', symbol: 'hand.thumbsdown.fill', glyph: '✕' },
} as const;

// SF Symbol on iOS, simple glyph fallback elsewhere.
export function Icon({ name, fallback, size = 20, color }: { name: SymbolViewProps['name']; fallback: string; size?: number; color: string }) {
  return (
    <SymbolView
      name={name}
      size={size}
      tintColor={color}
      fallback={<Text style={{ fontSize: size * 0.9, color, lineHeight: size * 1.1, textAlign: 'center', width: size }}>{fallback}</Text>}
    />
  );
}

export const posterUri = (movie: any, size = 'w342') => (movie?.poster ? imageUrl(movie.poster, size) : '');

export function Poster({ movie, size = 'w342', style }: { movie: any; size?: string; style?: StyleProp<any> }) {
  const p = usePalette();
  const uri = posterUri(movie, size);
  return uri
    ? <Image source={{ uri }} style={style} contentFit="cover" transition={150} />
    : <View style={[style, { backgroundColor: p.fill, alignItems: 'center', justifyContent: 'center' }]}><Text style={{ color: p.label3, fontSize: 22 }}>🎬</Text></View>;
}

export function LargeTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  const p = usePalette();
  return (
    <View style={styles.titleRow}>
      <Text style={[styles.largeTitle, { color: p.label }]}>{typeof children === 'string' ? t(children) : children}</Text>
      {right}
    </View>
  );
}

const tx = (children: ReactNode) => (typeof children === 'string' ? t(children) : String(children));

export function SectionHeader({ children }: { children: ReactNode }) {
  const p = usePalette();
  return <Text style={[styles.sectionHeader, { color: p.label2 }]}>{tx(children).toUpperCase()}</Text>;
}

export function SectionFooter({ children }: { children: ReactNode }) {
  const p = usePalette();
  return <Text style={[styles.sectionFooter, { color: p.label2 }]}>{typeof children === 'string' ? t(children) : children}</Text>;
}

export function Group({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  return <View style={[styles.group, { backgroundColor: p.cell }, style]}>{children}</View>;
}

export function Row({ title, subtitle, value, onPress, left, right, destructive, centered, last, titleStyle }: {
  title: ReactNode; subtitle?: ReactNode; value?: string; onPress?: () => void; left?: ReactNode; right?: ReactNode;
  destructive?: boolean; centered?: boolean; last?: boolean; titleStyle?: StyleProp<TextStyle>;
}) {
  const p = usePalette();
  const content = (
    <View style={[styles.row, centered && { justifyContent: 'center' }]}>
      {left}
      <View style={[styles.rowText, centered && { alignItems: 'center' }]}>
        <Text numberOfLines={1} style={[styles.rowTitle, { color: destructive ? p.red : centered ? p.tint : p.label }, titleStyle]}>{typeof title === 'string' ? t(title) : title}</Text>
        {typeof subtitle === 'string' && subtitle
          ? <Text numberOfLines={1} style={[styles.rowSubtitle, { color: p.label2 }]}>{t(subtitle)}</Text>
          : subtitle ? <View style={{ marginTop: 3 }}>{subtitle}</View> : null}
      </View>
      {value ? <Text numberOfLines={1} style={[styles.rowValue, { color: p.label2 }]}>{value}</Text> : null}
      {right}
      {onPress && !centered && !right ? <Text style={[styles.chevron, { color: p.label3 }]}>›</Text> : null}
      {!last ? <View style={[styles.separator, { backgroundColor: p.separator, left: left ? 60 : 16 }]} /> : null}
    </View>
  );
  if (!onPress) return content;
  return <Pressable onPress={onPress} style={({ pressed }) => pressed && { backgroundColor: p.pressed }}>{content}</Pressable>;
}

export function Stars({ value, onChange, size = 30 }: { value: number | null; onChange?: (n: number) => void; size?: number }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map(n => (
        <Pressable key={n} onPress={() => onChange?.(n)} disabled={!onChange} hitSlop={4} accessibilityRole="button" accessibilityLabel={t(n > 1 ? '{n} stars' : '{n} star', { n })}>
          <Icon name={n <= (value || 0) ? 'star.fill' : 'star'} fallback={n <= (value || 0) ? '★' : '☆'} size={size * 0.8} color={n <= (value || 0) ? p.orange : p.label3} />
        </Pressable>
      ))}
    </View>
  );
}

export function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.chip, { backgroundColor: on ? p.tint : p.cell, borderColor: on ? p.tint : p.separator, transform: [{ scale: pressed ? 0.95 : 1 }] }]}>
      <Text style={[styles.chipText, { color: on ? '#fff' : p.label }]}>{on ? '✓ ' : ''}{t(label)}</Text>
    </Pressable>
  );
}

export function Button({ title, onPress, kind = 'filled', disabled, style }: { title: string; onPress: () => void; kind?: 'filled' | 'tinted' | 'gray'; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  const bg = kind === 'filled' ? p.tint : kind === 'tinted' ? p.tintSoft : p.fill;
  const fg = kind === 'filled' ? '#fff' : kind === 'tinted' ? p.tint : p.label;
  return (
    <Pressable disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.button, { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.8 : 1 }, style]}>
      <Text style={[styles.buttonText, { color: fg }]}>{t(title)}</Text>
    </Pressable>
  );
}

// iOS segmented control.
export function Segmented<T extends string>({ options, value, onChange }: { options: readonly (readonly [T, string])[]; value: T; onChange: (value: T) => void }) {
  const p = usePalette();
  return (
    <View style={[styles.segment, { backgroundColor: p.fill }]} accessibilityRole="tablist">
      {options.map(([key, label]) => {
        const on = key === value;
        return (
          <Pressable key={key} onPress={() => onChange(key)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[styles.segmentButton, on && { backgroundColor: p.segmentOn }]}>
            <Text style={[styles.segmentText, { color: p.label, fontWeight: on ? '600' : '500' }]}>{t(label)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export const genreList = (genres: string[] = []) => genres.map(genre => t(genre)).join(', ');
export const metaLine = (movie: any) => [movie.year, formatRuntime(movie.details?.runtime || movie.runtime), movie.details?.certification].filter(Boolean).join(' · ');
const formatRuntime = (m: number) => (!m ? '' : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`);

export const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  largeTitle: { fontSize: 34, fontWeight: '700', letterSpacing: 0.37 },
  sectionHeader: { fontSize: 13, paddingHorizontal: 32, paddingBottom: 7, marginTop: 28 },
  sectionFooter: { fontSize: 13, lineHeight: 18, paddingHorizontal: 32, paddingTop: 7 },
  group: { marginHorizontal: 16, borderRadius: 12, overflow: 'hidden' },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 17 },
  rowSubtitle: { fontSize: 14, marginTop: 2 },
  rowValue: { fontSize: 17, maxWidth: '50%' },
  chevron: { fontSize: 24, fontWeight: '300', marginTop: -2 },
  separator: { position: 'absolute', right: 0, bottom: 0, height: StyleSheet.hairlineWidth },
  chip: { minHeight: 40, paddingHorizontal: 16, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' },
  chipText: { fontSize: 16, fontWeight: '500' },
  button: { minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  buttonText: { fontSize: 17, fontWeight: '600' },
  segment: { flexDirection: 'row', marginHorizontal: 16, padding: 2, borderRadius: 9 },
  segmentButton: { flex: 1, minHeight: 30, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontSize: 13 },
});

export const isIOS = Platform.OS === 'ios';

// Focuses a text field once a sheet has finished sliding up. With autoFocus the keyboard opens mid-animation
// and iOS scrolls the sheet's content up under its title bar, hiding the first label.
export function useFocusWhenOpen(enabled = true) {
  const ref = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    if (!enabled) return;
    const timer = setTimeout(() => ref.current?.focus(), 450);
    return () => clearTimeout(timer);
  }, [enabled]);
  return ref;
}
