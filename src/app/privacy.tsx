import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { getReceiptRepository } from '@/db/database';
import { clearAnonymousSession } from '@/features/auth/anonymousAuth';
import { cleanExports } from '@/features/receipts/export';
import { cleanupAllTemporaryImages } from '@/features/receipts/image';
import { layout, spacing, type, useColors } from '@/theme';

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
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[layout.column, styles.content]}>
      <Stack.Screen options={{
        headerRight: () => <Button variant="link" title="Done" onPress={() => router.back()} />,
      }} />
      <View style={styles.section}>
        <Text style={[type.heading, { color: c.text }]} accessibilityRole="header">How scans work</Text>
        <Text style={[type.body, { color: c.textSecondary }]}>
          Our processing service and AI provider receive your photo to read the receipt.
          We don’t intentionally keep photos on our servers. Only scan information you’re comfortable sharing.
        </Text>
      </View>
      <View style={styles.section}>
        <Text style={[type.heading, { color: c.text }]} accessibilityRole="header">What stays on your device</Text>
        <Text style={[type.body, { color: c.textSecondary }]}>
          ReceiptSheet keeps the photo until you finish reviewing it. Saved details stay on this
          device and use its security. There’s no ReceiptSheet account, cloud backup or sync.
        </Text>
        <Text style={[type.body, { color: c.textSecondary }]}>
          Uninstalling the app removes local records. Device backups may still contain copies.
        </Text>
      </View>
      <View style={[styles.section, styles.delete, { borderColor: c.border }]}>
        <Text style={[type.heading, { color: c.text }]} accessibilityRole="header">Clear local data</Text>
        <Text style={[type.body, { color: c.textSecondary }]}>
          This removes saved receipts and temporary files from the app. It won’t delete exports,
          shared copies or data held by processing providers.
        </Text>
        <Button title="Delete all local receipts" icon={{ ios: 'trash', android: 'delete', web: 'delete' }} variant="destructive" onPress={confirmDeleteAll} loading={deleting} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  section: { gap: spacing.sm },
  delete: { paddingTop: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth },
});
