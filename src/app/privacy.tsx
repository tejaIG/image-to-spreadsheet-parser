import { router, Stack, usePreventRemove } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { getReceiptRepository } from '@/db/database';
import { deleteAnonymousAccount } from '@/features/auth/anonymousAuth';
import { cleanExports } from '@/features/receipts/export';
import { cleanupAllTemporaryImages } from '@/features/receipts/image';
import { parserConfigFromEnv } from '@/features/receipts/parser';
import { layout, spacing, type, useColors } from '@/theme';

const SUPPORT_EMAIL = 'help@fetchnest.shop';

export default function PrivacyScreen() {
  const c = useColors();
  const [busy, setBusy] = useState<'receipts' | 'account' | null>(null);
  const busyRef = useRef(false);

  const run = async (kind: 'receipts' | 'account', task: () => Promise<void>, errorMessage: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(kind);
    try {
      await task();
    } catch {
      Alert.alert('Couldn’t finish deletion', errorMessage);
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  usePreventRemove(busy !== null, () => {});

  const confirmDeleteAll = () => {
    Alert.alert(
      'Delete all local receipts?',
      'Every saved receipt and temporary receipt file in this app will be deleted. Files you already exported are unaffected. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete all', style: 'destructive', onPress: () => void run('receipts', async () => {
          await (await getReceiptRepository()).removeAll();
          cleanupAllTemporaryImages(true);
          cleanExports(true, true);
          Alert.alert('Receipts deleted', 'Your local receipt records and app-owned temporary files were deleted.');
        }, 'Please try again. Some local data may already have been removed.') },
      ],
    );
  };

  const confirmDeleteAccount = () => {
    Alert.alert('Delete scanning account?', 'This removes the anonymous identity used by our scanning service. Your saved receipts stay on this device. Your next remote scan will create a new identity.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete account', style: 'destructive', onPress: () => void run('account', async () => {
        const config = parserConfigFromEnv();
        if (config.mode !== 'live' || !config.supabaseUrl || !config.publishableKey) {
          Alert.alert('Scanning account unavailable', 'This build cannot contact the scanning service.');
          return;
        }
        const deleted = await deleteAnonymousAccount({ supabaseUrl: config.supabaseUrl, publishableKey: config.publishableKey }, config.url);
        Alert.alert(deleted ? 'Scanning account deleted' : 'No scanning account found',
          deleted ? 'Your anonymous scanning identity and local credentials were removed.' : 'This device has no saved scanning credentials.');
      }, 'Check your connection and try again. For help, email ' + SUPPORT_EMAIL + '.') },
    ]);
  };

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[layout.column, styles.content]}>
      <Stack.Screen options={{
        headerRight: () => <Button variant="link" title="Done" disabled={busy !== null} onPress={() => router.dismissTo('/')} />,
      }} />
      <View style={styles.section}>
        <Text style={[type.heading, { color: c.text }]} accessibilityRole="header">How scans work</Text>
        <Text style={[type.body, { color: c.textSecondary }]}>
          When you choose to scan, your photo is sent over HTTPS to our processing service (Supabase) and AI provider (currently Google Gemini) to read the receipt. We do not intentionally store receipt images or extracted fields on our servers. Providers may process and retain data under their own terms. Only scan information you are comfortable sharing.
        </Text>
      </View>
      <View style={styles.section}>
        <Text style={[type.heading, { color: c.text }]} accessibilityRole="header">Anonymous scanning account</Text>
        <Text style={[type.body, { color: c.textSecondary }]}>
          We create an anonymous identifier and store short-lived usage counters to protect the scanning service from abuse. Credentials are stored in secure device storage. You can delete the scanning account below. We do not ask for your name, email or password to scan.
        </Text>
        <Button title="Delete scanning account" variant="destructive" loading={busy === 'account'} disabled={busy !== null} onPress={confirmDeleteAccount} />
      </View>
      <View style={styles.section}>
        <Text style={[type.heading, { color: c.text }]} accessibilityRole="header">What stays on your device</Text>
        <Text style={[type.body, { color: c.textSecondary }]}>
          Saved receipt details stay on this device. Photos are temporary during review. No receipt sync or account backup is provided by ReceiptSheet. Device backups may still contain copies.
        </Text>
      </View>
      <View style={[styles.section, styles.delete, { borderColor: c.border }]}>
        <Text style={[type.heading, { color: c.text }]} accessibilityRole="header">Clear local receipts</Text>
        <Text style={[type.body, { color: c.textSecondary }]}>
          This removes saved receipts and app-owned temporary files. It will not remove exported copies or data retained by providers.
        </Text>
        <Button title="Delete all local receipts" icon={{ ios: 'trash', android: 'delete', web: 'delete' }} variant="destructive" onPress={confirmDeleteAll} loading={busy === 'receipts'} disabled={busy !== null} />
      </View>
      <View style={[styles.section, styles.delete, { borderColor: c.border }]}>
        <Text accessibilityRole="header" style={[type.heading, { color: c.text }]}>Privacy contact</Text>
        <Text style={[type.body, { color: c.textSecondary }]}>For privacy questions or data deletion requests, email {SUPPORT_EMAIL}.</Text>
        <Button title="Email support" variant="link" disabled={busy !== null} onPress={() => {
          void Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => Alert.alert('Email support', SUPPORT_EMAIL));
        }} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  section: { gap: spacing.sm },
  delete: { paddingTop: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth },
});
