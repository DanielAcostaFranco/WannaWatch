'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { router } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { SwipeDeck } from '@/components/swipe-deck';
import { deck, retryCatalog, swipe, useEngine } from '@/lib/engine';
import { Button, usePalette } from '@/lib/ui';
import { reasonFor } from '../../../src/views/common.js';
import { t } from '@/lib/i18n';

export const openMovie = (id: number, extra = '') => router.push(`/movie/${id}${extra}` as any);

// The swipe deck plus its loading / error / empty states. Used by Discover and onboarding.
export function DeckArea({ onboarding }: { onboarding?: boolean }) {
  const state = useEngine();
  const p = usePalette();
  const d = deck();
  if (!d.current) {
    return (
      <View style={styles.center}>
        {d.error ? (
          <>
            <Text style={[styles.emptyTitle, { color: p.label }]}>{t('Can’t reach the movie catalog')}</Text>
            <Text style={[styles.emptyBody, { color: p.label2 }]}>{d.error}</Text>
            <Button title={t('Try Again')} onPress={retryCatalog} />
          </>
        ) : d.loading ? (
          <>
            <ActivityIndicator />
            <Text style={[styles.emptyBody, { color: p.label2 }]}>{t('Finding movies for you…')}</Text>
          </>
        ) : (
          <>
            <Text style={[styles.emptyTitle, { color: p.label }]}>{t('You’re all caught up')}</Text>
            <Text style={[styles.emptyBody, { color: p.label2 }]}>{t('Try broadening your taste in Profile, or search for something specific.')}</Text>
            <Button title={t('Find More')} onPress={retryCatalog} />
          </>
        )}
      </View>
    );
  }
  return (
    <SwipeDeck
      current={d.current}
      next={d.next}
      reason={onboarding ? '' : reasonFor(d.current, state)}
      onSwipe={swipe}
      onOpen={() => openMovie(d.current.id)}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  emptyTitle: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  emptyBody: { fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: 8 },
});
