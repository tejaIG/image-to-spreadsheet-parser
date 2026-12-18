import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { getReceiptRepository } from '@/db/database';
import { clearAnonymousSession } from '@/features/auth/anonymousAuth';
import { cleanExports } from '@/features/receipts/export';
import { cleanupAllTemporaryImages } from '@/features/receipts/image';
import { PRIVACY_NOTICE } from '@/features/receipts/privacy';
import { spacing, useColors } from '@/theme';

export default function PrivacyScreen() {
  const c = useColors();
  const [deleting, setDeleting] = useState(false);

  const deleteAll = async () => {
    setDeleting(true);
    try {
      await (await getReceiptRepository()).removeAll();
      cleanupAllTemporaryImages();
      cleanExports(true);
      clearAnonymousSession();
      Alert.alert('Receipts deleted', 'All receipt records on this device were deleted.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch {
      Alert.alert("Couldn't delete receipts", 'Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  const confirmDeleteAll = () => {
    Alert.alert(
      'Delete all local receipts?',
      'Every saved receipt on this device will be deleted. Files you already exported are not affected. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete all', style: 'destructive', onPress: () => void deleteAll() },
      ],
    );
  };

  return (
    <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.content}>
      <Text style={[styles.heading, { color: c.text }]} accessibilityRole="header">
        How your receipts are handled
      </Text>
      <Text style={[styles.body, { color: c.text }]}>{PRIVACY_NOTICE}</Text>
      <Text style={[styles.body, { color: c.textSecondary }]}>
        There is no account, cloud backup or sync. Receipt records are stored only on this device, protected by
        your device&apos;s own security. Receipt photos are kept only while you review them. Uninstalling the app
        removes its records; your device&apos;s own backups may behave differently.
      </Text>

      <View style={styles.section}>
        <Text style={[styles.heading, { color: c.text }]} accessibilityRole="header">
          Local data
        </Text>
        <Text style={[styles.body, { color: c.textSecondary }]}>
          Deleting removes saved receipt records and temporary receipt files from this app. It can&apos;t remove
          files you already exported or shared, or data a processing provider may have retained.
        </Text>
        <Button title="Delete all local receipts" variant="destructive" onPress={confirmDeleteAll} loading={deleting} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  section: { gap: spacing.md, marginTop: spacing.lg },
  heading: { fontSize: 20, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 24 },
});
