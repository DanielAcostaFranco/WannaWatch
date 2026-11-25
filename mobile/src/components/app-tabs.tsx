'use no memo'; // Re-renders when the language changes (engine state).

import { NativeTabs } from 'expo-router/native-tabs';

import { newMatchCount, useEngine } from '@/lib/engine';
import { usePalette } from '@/lib/ui';
import { t } from '@/lib/i18n';

// Native iOS tab bar (UITabBarController) with SF Symbols.
export default function AppTabs() {
  useEngine();
  const p = usePalette();
  return (
    <NativeTabs tintColor={p.tint} labelStyle={{ selected: { color: p.tint } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{t('Discover')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'sparkles', selected: 'sparkles' }} md="auto_awesome" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="search">
        <NativeTabs.Trigger.Label>{t('Search')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="watchlist">
        <NativeTabs.Trigger.Label>{t('Watchlist')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'bookmark', selected: 'bookmark.fill' }} md="bookmark_border" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="together">
        <NativeTabs.Trigger.Label>{t('Together')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.2', selected: 'person.2.fill' }} md="group" />
        {newMatchCount() ? <NativeTabs.Trigger.Badge>{String(newMatchCount())}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>{t('Profile')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
