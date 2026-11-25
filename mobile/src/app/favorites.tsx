'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { router } from 'expo-router';

import { FavoritesStep } from './onboarding';

// Profile → Movies You Love: the same grid as the first run, any time. Each pick teaches the taste model.
export default function FavoritesScreen() {
  return <FavoritesStep onDone={() => router.back()} />;
}
