'use no memo'; // Reads live engine state (onboarded) through the engine store.

import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Platform, Pressable, Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { MatchBanner } from '@/components/match-banner';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useEngine } from '@/lib/engine';
import { t } from '@/lib/i18n';
import { usePalette } from '@/lib/ui';

SplashScreen.preventAutoHideAsync();

// Forms with text fields get a solid title bar, so content starts below it and iOS has nothing to scroll
// when the keyboard opens (with the see-through bar the form jumped up under the title).
const solidBar = (bg: string) => ({ headerTransparent: false, headerStyle: { backgroundColor: bg }, headerShadowVisible: false });

// On iPhone you close a sheet by swiping it down. The web version has no such gesture, so sheets get a button.
function closeButton(label: 'Done' | 'Cancel', color: string) {
  if (Platform.OS !== 'web') return {};
  return {
    headerTitleAlign: 'center' as const,
    headerLeft: () => (
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12} accessibilityRole="button" style={{ paddingHorizontal: 16 }}>
        <Text style={{ color, fontSize: 17, fontWeight: label === 'Done' ? '600' : '400' }}>{t(label)}</Text>
      </Pressable>
    ),
  };
}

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
        <Stack screenOptions={{ headerTintColor: p.tint, ...(Platform.OS === 'web' ? { headerTitleStyle: { color: p.label } } : {}) }}>
          {/* First run: full-screen onboarding without the tab bar. Switches automatically when it's done. */}
          <Stack.Protected guard={!state.onboarded}>
            <Stack.Screen name="onboarding" options={{ headerShown: false, animation: 'fade' }} />
          </Stack.Protected>
          <Stack.Protected guard={state.onboarded}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'fade' }} />
            <Stack.Screen name="genres" options={{ ...closeButton('Done', p.tint), presentation: 'modal', title: t('Favorite Genres') }} />
            <Stack.Screen name="hidden-genres" options={{ ...closeButton('Done', p.tint), presentation: 'modal', title: t('Hidden Genres') }} />
            <Stack.Screen name="rating" options={{ ...closeButton('Done', p.tint), presentation: 'modal', title: t('Content Rating') }} />
            <Stack.Screen name="services" options={{ ...closeButton('Done', p.tint), presentation: 'modal', title: t('My Services') }} />
            <Stack.Screen name="tonight" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="people" options={{ ...closeButton('Done', p.tint), presentation: 'modal', title: t('Actors & Directors') }} />
            <Stack.Screen name="signin" options={{ ...closeButton('Cancel', p.tint), ...solidBar(p.bg), presentation: 'modal', title: t('Account') }} />
            <Stack.Screen name="new-group" options={{ ...closeButton('Cancel', p.tint), ...solidBar(p.bg), presentation: 'modal', title: t('New Group') }} />
            <Stack.Screen name="group/[id]" options={{ ...solidBar(p.bg), title: '', headerBackTitle: t('Together') }} />
            <Stack.Screen name="favorites" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="language" options={{ ...closeButton('Done', p.tint), presentation: 'modal', title: t('Language') }} />
            <Stack.Screen name="region" options={{ ...closeButton('Done', p.tint), presentation: 'modal', title: t('Streaming Region') }} />
          </Stack.Protected>
          <Stack.Screen name="movie/[id]" options={{ presentation: 'modal', headerShown: false }} />
        </Stack>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
