// PLACEHOLDER: replaced by the history milestone (adds "Delete all local receipts").
import { ScrollView, StyleSheet, Text } from 'react-native';

import { PRIVACY_NOTICE } from '@/features/receipts/privacy';
import { spacing, useColors } from '@/theme';

export default function PrivacyScreen() {
  const c = useColors();
  return (
    <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={styles.content}>
      <Text style={[styles.body, { color: c.text }]}>{PRIVACY_NOTICE}</Text>
      <Text style={[styles.body, { color: c.textSecondary }]}>
        There is no account, cloud backup or sync. Receipt records are stored only on this device.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md },
  body: { fontSize: 17, lineHeight: 24 },
});
