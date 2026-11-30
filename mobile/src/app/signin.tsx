'use no memo'; // Reads live engine state through plain function calls; the React Compiler must not cache them.

import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { currentAccount, saveDisplayName, sendSignInCode, useEngine, validEmail, verifySignInCode } from '@/lib/engine';
import { t } from '@/lib/i18n';
import { Button, useFocusWhenOpen, usePalette } from '@/lib/ui';

// Email → 8-digit code → your name. No passwords, no links to tap.
export default function SignInScreen() {
  useEngine();
  const p = usePalette();
  const [step, setStep] = useState<'email' | 'code' | 'name'>(currentAccount() ? 'name' : 'email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState(currentAccount()?.name || '');
  const [busy, setBusy] = useState(false);
  const emailField = useFocusWhenOpen(step === 'email');
  const [error, setError] = useState('');

  // Signed in from the email link while this screen was open: go to the name step.
  if (step !== 'name' && currentAccount()) setTimeout(() => setStep('name'), 0);

  const run = async (task: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await task(); } catch (e: any) { setError(e?.message || t('Something went wrong. Try again.')); } finally { setBusy(false); }
  };
  const send = () => run(async () => { await sendSignInCode(email); setStep('code'); });
  const verify = () => run(async () => {
    await verifySignInCode(email, code);
    if (currentAccount()?.name) router.back(); else setStep('name');
  });
  const finish = () => run(async () => { if (name.trim()) await saveDisplayName(name); router.back(); });

  const input = [styles.input, { backgroundColor: p.cell, color: p.label }];
  return (
    <ScrollView contentInsetAdjustmentBehavior="never" style={{ flex: 1, backgroundColor: p.bg }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {step === 'email' ? (
          <>
            <Text style={[styles.title, { color: p.label }]}>{t('Sign in to WannaWatch')}</Text>
            <Text style={[styles.text, { color: p.label2 }]}>{t('We’ll email you an 8-digit code. Your account syncs your lists and lets you watch together with friends.')}</Text>
            <TextInput ref={emailField} value={email} onChangeText={setEmail} placeholder={t('Email address')} placeholderTextColor={p.label3} style={input}
              keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" returnKeyType="send" onSubmitEditing={send} />
            <Button title={busy ? t('Sending…') : t('Send Code')} onPress={send} disabled={busy || !validEmail(email)} />
          </>
        ) : step === 'code' ? (
          <>
            <Text style={[styles.title, { color: p.label }]}>{t('Check your email')}</Text>
            <Text style={[styles.text, { color: p.label2 }]}>{t('We sent an email to {email}. Open it on this iPhone and tap the link, or enter the code if it has one.', { email: email.trim() })}</Text>
            <TextInput value={code} onChangeText={value => setCode(value.replace(/\D/g, '').slice(0, 8))} placeholder="12345678" placeholderTextColor={p.label3}
              style={[input, styles.code]} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" returnKeyType="done" onSubmitEditing={verify} autoFocus />
            <Button title={busy ? t('Checking…') : t('Sign In')} onPress={verify} disabled={busy || code.length < 6} />
            <Button kind="gray" title={t('Use a different email')} onPress={() => { setStep('email'); setCode(''); setError(''); }} />
          </>
        ) : (
          <>
            <Text style={[styles.title, { color: p.label }]}>{t('What should friends call you?')}</Text>
            <Text style={[styles.text, { color: p.label2 }]}>{t('Shown to people in your Watch Together groups.')}</Text>
            <TextInput value={name} onChangeText={setName} placeholder={t('Your name')} placeholderTextColor={p.label3} style={input}
              autoCapitalize="words" textContentType="givenName" returnKeyType="done" onSubmitEditing={finish} maxLength={40} autoFocus />
            <Button title={t('Done')} onPress={finish} disabled={busy} />
          </>
        )}
        {busy ? <ActivityIndicator /> : null}
        {error ? <Text style={[styles.error, { color: p.red }]}>{error}</Text> : null}
        <View style={{ height: 24 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: 20, gap: 14 },
  title: { fontSize: 28, fontWeight: '700', marginTop: 8 },
  text: { fontSize: 16, lineHeight: 22 },
  input: { minHeight: 50, borderRadius: 12, paddingHorizontal: 16, fontSize: 17 },
  code: { fontSize: 28, letterSpacing: 8, textAlign: 'center', fontVariant: ['tabular-nums'] },
  error: { fontSize: 15, textAlign: 'center' },
});
