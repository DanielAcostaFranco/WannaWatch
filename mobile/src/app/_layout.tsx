'use no memo'; // Reads live engine state (onboarded) through the engine store.

import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { MatchBanner } from '@/components/match-banner';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useEngine } from '@/lib/engine';
import { t } from '@/lib/i18n';
import { usePalette } from '@/lib/ui';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const state = useEngine();
  const scheme = useColorScheme();
  const p = usePalette();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = { ...base, colors: { ...base.colors, primary: p.tint, background: p.bg, card: p.elevated } };
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={theme}>
        <AnimatedSplashOverlay />
        <MatchBanner />
        <Stack screenOptions={{ headerTintColor: p.tint }}>
          {/* First run: full-screen onboarding without the tab bar. Switches automatically when it's done. */}
          <Stack.Protected guard={!state.onboarded}>
            <Stack.Screen name="onboarding" options={{ headerShown: false, animation: 'fade' }} />
          </Stack.Protected>
          <Stack.Protected guard={state.onboarded}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'fade' }} />
            <Stack.Screen name="genres" options={{ presentation: 'modal', title: t('Favorite Genres') }} />
            <Stack.Screen name="hidden-genres" options={{ presentation: 'modal', title: t('Hidden Genres') }} />
            <Stack.Screen name="rating" options={{ presentation: 'modal', title: t('Content Rating') }} />
            <Stack.Screen name="services" options={{ presentation: 'modal', title: t('My Services') }} />
            <Stack.Screen name="tonight" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="people" options={{ presentation: 'modal', title: t('Actors & Directors') }} />
            <Stack.Screen name="signin" options={{ presentation: 'modal', title: t('Account') }} />
            <Stack.Screen name="new-group" options={{ presentation: 'modal', title: t('New Group') }} />
            <Stack.Screen name="group/[id]" options={{ title: '', headerBackTitle: t('Together') }} />
            <Stack.Screen name="favorites" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="language" options={{ presentation: 'modal', title: t('Language') }} />
            <Stack.Screen name="region" options={{ presentation: 'modal', title: t('Streaming Region') }} />
          </Stack.Protected>
          <Stack.Screen name="movie/[id]" options={{ presentation: 'modal', headerShown: false }} />
        </Stack>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
