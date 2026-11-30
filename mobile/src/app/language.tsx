'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { router } from 'expo-router';
import { ScrollView, Text } from 'react-native';

import { deviceLanguage, setLanguagePref, useEngine } from '@/lib/engine';
import { languageName, LANGUAGES, t } from '@/lib/i18n';
import { Group, Row, SectionFooter, usePalette } from '@/lib/ui';

export default function LanguageScreen() {
  const state = useEngine();
  const p = usePalette();
  const check = (on: boolean) => <Text style={{ color: p.tint, fontSize: 18, width: 20 }}>{on ? '✓' : ''}</Text>;
  const choose = (code: string | null) => { setLanguagePref(code); router.back(); };
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: p.bg }} contentContainerStyle={{ paddingTop: 16, paddingBottom: 32 }}>
      <Group>
        <Row title={t('Automatic')} subtitle={t('Same as this device: {language}', { language: languageName(deviceLanguage()) })}
          right={check(!state.prefs.language)} onPress={() => choose(null)} />
        {LANGUAGES.map((language, i) => (
          <Row key={language.code} title={language.name} last={i === LANGUAGES.length - 1}
            right={check(state.prefs.language === language.code)} onPress={() => choose(language.code)} />
        ))}
      </Group>
      <SectionFooter>{t('Changes the app and movie titles, summaries and trailers where TMDB has them.')}</SectionFooter>
    </ScrollView>
  );
}
