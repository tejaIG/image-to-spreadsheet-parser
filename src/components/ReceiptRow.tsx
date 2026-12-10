import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatAmount, formatReceiptDate } from '@/features/receipts/format';
import type { SavedReceipt } from '@/features/receipts/types';
import { minTouch, spacing, useColors } from '@/theme';

export function ReceiptRow({ receipt, onPress }: { receipt: SavedReceipt; onPress: () => void }) {
  const c = useColors();
  const date = formatReceiptDate(receipt.date) ?? 'No date';
  const amount = formatAmount(receipt.total, receipt.currency);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${receipt.merchant}, ${amount}, ${date}`}
      accessibilityHint="Opens the receipt to edit"
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderColor: c.border, opacity: pressed ? 0.6 : 1 }]}>
      <View style={styles.main}>
        <Text style={[styles.merchant, { color: c.text }]} numberOfLines={1}>
          {receipt.merchant}
        </Text>
        <Text style={[styles.date, { color: c.textSecondary }]}>{date}</Text>
      </View>
      <Text style={[styles.amount, { color: c.text }]}>{amount}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: minTouch,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm + 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  main: { flex: 1, gap: 2 },
  merchant: { fontSize: 17, fontWeight: '500' },
  date: { fontSize: 14 },
  amount: { fontSize: 17, fontVariant: ['tabular-nums'] },
});
