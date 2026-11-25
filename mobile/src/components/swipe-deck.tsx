import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing, FadeOut, interpolate, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming, ZoomIn, type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { shortServiceName, whereToWatchFor, type Action, type Movie } from '@/lib/engine';
import { GESTURE, genreList, Icon, metaLine, posterUri } from '@/lib/ui';
import { t } from '@/lib/i18n';

const COMMIT_DISTANCE = 110;

function gestureFor(dx: number, dy: number): Action | null {
  'worklet';
  if (Math.hypot(dx, dy) < 24) return null;
  if (Math.abs(dx) >= Math.abs(dy) * 0.9) return dx > 0 ? 'want' : 'pass';
  return dy < 0 ? 'seen-like' : 'seen-dislike';
}

const haptic = (style: Haptics.ImpactFeedbackStyle) => { if (Platform.OS !== 'web') Haptics.impactAsync(style).catch(() => {}); };

function CardFace({ movie, reason }: { movie: Movie; reason?: string }) {
  const providers = movie.details?.providers?.stream || [];
  const where = whereToWatchFor(movie);
  const service = where.mine ? t('On {service}', { service: shortServiceName(where.mine.name) }) : where.free ? t('Free on {service}', { service: shortServiceName(where.free.name) }) : '';
  return (
    <View style={StyleSheet.absoluteFill}>
      <Image source={{ uri: posterUri(movie, 'w780') }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} />
      <LinearGradient colors={['rgba(0,0,0,0.35)', 'transparent', 'transparent', 'rgba(0,0,0,0.75)', 'rgba(0,0,0,0.95)']} locations={[0, 0.22, 0.42, 0.72, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.pills}>
        {movie.voteAverage ? <View style={styles.pill}><Text style={styles.pillText}><Text style={{ color: '#ffcc00' }}>★</Text> {movie.voteAverage.toFixed(1)}</Text></View> : null}
        {service ? <View style={[styles.pill, { backgroundColor: 'rgba(48,209,88,0.88)' }]}><Text style={styles.pillText}>▶ {service}</Text></View> : null}
        {reason ? <View style={[styles.pill, { backgroundColor: 'rgba(229,16,29,0.78)' }]}><Text style={styles.pillText}>✦ {reason}</Text></View> : null}
      </View>
      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={2}>{movie.title}</Text>
        <Text style={styles.meta} numberOfLines={1}>{[metaLine(movie), genreList(movie.genres)].filter(Boolean).join(' · ')}</Text>
        {movie.overview ? <Text style={styles.overview} numberOfLines={3}>{movie.overview}</Text> : null}
        {providers.length ? (
          <View style={styles.providers}>
            <Text style={styles.providersLabel}>{t('Stream on')}</Text>
            {providers.slice(0, 4).map((p: any) => p.logo ? <Image key={p.id} source={{ uri: p.logo }} style={styles.providerLogo} /> : null)}
          </View>
        ) : null}
      </View>
    </View>
  );
}

// The ghost panel in the middle of the deck that previews the action while dragging.
function Ghost({ action, strength }: { action: Action | null; strength: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({
    opacity: action ? 0.35 + strength.get() * 0.65 : 0,
    transform: [{ translateX: -100 }, { translateY: -60 }, { scale: 0.88 + strength.get() * 0.12 }],
  }));
  if (!action) return null;
  const g = GESTURE[action];
  return (
    <Animated.View pointerEvents="none" style={[styles.ghost, { borderColor: g.color, shadowColor: g.color }, style]}>
      <Icon name={g.symbol} fallback={g.glyph} size={46} color={g.color} />
      <Text style={[styles.ghostLabel, { color: g.color }]}>{t(g.label).toUpperCase()}</Text>
      <Text style={styles.ghostDetail}>{t(g.detail)}</Text>
    </Animated.View>
  );
}

// Big stamp that lands when a swipe is committed.
function Stamp({ action }: { action: Action }) {
  const g = GESTURE[action];
  return (
    // Outer view animates in/out; inner view holds the tilt, so the two transforms don't fight.
    <Animated.View pointerEvents="none" entering={ZoomIn.duration(220)} exiting={FadeOut.duration(250)} style={styles.stamp}>
      <View style={{ alignItems: 'center', transform: [{ rotate: action === 'pass' ? '8deg' : '-8deg' }] }}>
        <Icon name={g.symbol} fallback={g.glyph} size={92} color={g.color} />
        <Text style={[styles.stampLabel, { color: g.color }]}>{t(g.label).toUpperCase()}</Text>
      </View>
    </Animated.View>
  );
}

// One top card. Keyed by movie id, so every card starts centered with fresh animation values.
function TopCard({ movie, reason, progress, onPreview, onCommit, onOpen }: {
  movie: Movie; reason?: string; progress: SharedValue<number>;
  onPreview: (action: Action | null) => void; onCommit: (action: Action) => void; onOpen: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const leaving = useSharedValue(false);
  const [preview, setPreview] = useState<Action | null>(null);

  const showPreview = (action: Action | null) => { setPreview(action); onPreview(action); };

  useAnimatedReaction(
    () => gestureFor(x.get(), y.get()),
    (now, before) => { if (now !== before && !leaving.get()) scheduleOnRN(showPreview, now); },
  );

  const pan = Gesture.Pan()
    .minDistance(6)
    .onUpdate(e => {
      if (leaving.get()) return;
      x.set(e.translationX);
      y.set(e.translationY);
      progress.set(Math.min(1, Math.hypot(e.translationX, e.translationY) / COMMIT_DISTANCE));
    })
    .onEnd(e => {
      if (leaving.get()) return;
      const distance = Math.hypot(e.translationX, e.translationY);
      const speed = Math.hypot(e.velocityX, e.velocityY);
      const action = distance > COMMIT_DISTANCE || (distance > 45 && speed > 900) ? gestureFor(e.translationX, e.translationY) : null;
      if (action) {
        leaving.set(true);
        progress.set(1);
        const dx = action === 'want' ? 1 : action === 'pass' ? -1 : 0;
        const dy = action === 'seen-like' ? -1 : action === 'seen-dislike' ? 1 : 0;
        x.set(withTiming(x.get() + dx * width * 1.3, { duration: 260, easing: Easing.in(Easing.quad) }));
        y.set(withTiming(y.get() + dy * height, { duration: 260, easing: Easing.in(Easing.quad) }));
        scheduleOnRN(onCommit, action);
        return;
      }
      x.set(withSpring(0, { damping: 14, stiffness: 180 }));
      y.set(withSpring(0, { damping: 14, stiffness: 180 }));
      progress.set(withTiming(0, { duration: 150 }));
    });
  const tap = Gesture.Tap().maxDistance(8).onEnd((_e, ok) => { if (ok) scheduleOnRN(onOpen); });
  const gesture = Gesture.Exclusive(pan, tap);

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { rotate: `${x.get() / 16}deg` }],
  }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: leaving.get() ? 1 : progress.get() }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[styles.card, cardStyle]} accessible accessibilityLabel={`${movie.title}. ${t('Swipe right for watchlist, left to pass, up if you loved it, down if not for you.')}`}>
        <CardFace movie={movie} reason={reason} />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glow, { borderColor: preview ? GESTURE[preview].color : 'transparent' }, glowStyle]} />
        <Pressable onPress={onOpen} style={styles.more} hitSlop={8} accessibilityLabel={t('More about {title}', { title: movie.title })}>
          <Icon name="info.circle" fallback="ⓘ" size={24} color="#fff" />
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

export function SwipeDeck({ current, next, reason, onSwipe, onOpen }: {
  current: Movie; next: Movie | null; reason?: string; onSwipe: (action: Action) => void; onOpen: () => void;
}) {
  const progress = useSharedValue(0);
  const [preview, setPreview] = useState<{ id: number; action: Action | null }>({ id: current.id, action: null });
  const [stamp, setStamp] = useState<{ action: Action; at: number } | null>(null);
  const ghost = preview.id === current.id ? preview.action : null;

  // Hide the stamp shortly after it lands.
  useEffect(() => {
    if (!stamp) return;
    const t = setTimeout(() => setStamp(null), 520);
    return () => clearTimeout(t);
  }, [stamp]);

  const commit = (action: Action) => {
    haptic(action === 'want' || action === 'seen-like' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
    setPreview({ id: current.id, action: null });
    setStamp({ action, at: Date.now() });
    // Let the card fly off before the next one takes its place.
    setTimeout(() => { progress.set(0); onSwipe(action); }, 240);
  };

  const underStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(progress.get(), [0, 1], [0.95, 1]) }, { translateY: interpolate(progress.get(), [0, 1], [14, 0]) }],
  }));

  return (
    <View style={styles.deck}>
      {next ? <Animated.View style={[styles.card, styles.under, underStyle]}><CardFace movie={next} /></Animated.View> : null}
      <TopCard
        key={current.id}
        movie={current}
        reason={reason}
        progress={progress}
        onPreview={action => setPreview({ id: current.id, action })}
        onCommit={commit}
        onOpen={onOpen}
      />
      <Ghost action={ghost} strength={progress} />
      {stamp ? <Stamp key={stamp.at} action={stamp.action} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  deck: { flex: 1, marginHorizontal: 16, marginBottom: 12 },
  card: { ...StyleSheet.absoluteFill, borderRadius: 22, overflow: 'hidden', backgroundColor: '#1c1c1e', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
  under: { opacity: 0.85 },
  glow: { borderRadius: 22, borderWidth: 3 },
  pills: { position: 'absolute', top: 14, left: 14, right: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { height: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center' },
  pillText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  info: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 18, paddingRight: 60 },
  title: { color: '#fff', fontSize: 30, lineHeight: 33, fontWeight: '800', letterSpacing: -0.5 },
  meta: { color: 'rgba(255,255,255,0.82)', fontSize: 14, fontWeight: '500', marginTop: 6 },
  overview: { color: 'rgba(255,255,255,0.78)', fontSize: 14, lineHeight: 19, marginTop: 8 },
  providers: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 },
  providersLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '500' },
  providerLogo: { width: 28, height: 28, borderRadius: 7 },
  more: { position: 'absolute', right: 14, bottom: 16, width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  ghost: {
    position: 'absolute', left: '50%', top: '43%', width: 200, paddingVertical: 18, paddingHorizontal: 16, alignItems: 'center',
    borderWidth: 2, borderRadius: 20, backgroundColor: 'rgba(8,4,5,0.9)', shadowOpacity: 0.6, shadowRadius: 24, shadowOffset: { width: 0, height: 0 },
  },
  ghostLabel: { marginTop: 8, fontSize: 17, fontWeight: '900', letterSpacing: 1.4 },
  ghostDetail: { marginTop: 4, fontSize: 11, color: '#d8d0d0' },
  stamp: { position: 'absolute', alignSelf: 'center', top: '30%', alignItems: 'center' },
  stampLabel: { marginTop: 6, fontSize: 22, fontWeight: '900', letterSpacing: 2.6, textShadowColor: 'rgba(0,0,0,0.5)', textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 0 },
});
