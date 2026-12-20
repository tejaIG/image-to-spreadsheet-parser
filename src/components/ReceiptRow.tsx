import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppSymbol } from '@/components/AppSymbol';
import { formatAmount, formatReceiptDate } from '@/features/receipts/format';
import type { SavedReceipt } from '@/features/receipts/types';
import { layout, minTouch, spacing, type, useColors, useLayout } from '@/theme';

export function ReceiptRow({ receipt, first }: { receipt: SavedReceipt; first: boolean }) {
  const c = useColors();
  const { compact } = useLayout();
  const [focused, setFocused] = useState(false);
  const date = formatReceiptDate(receipt.date) ?? 'No date';
  const amount = formatAmount(receipt.total, receipt.currency);
  const stack = compact || receipt.total.length > 10;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${receipt.merchant}, ${amount}, ${date}`}
      accessibilityHint="Opens the receipt to edit"
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: receipt.id } })}
      style={({ pressed }) => [
        styles.row,
        !first && styles.separator,
        { borderColor: c.border, backgroundColor: pressed ? c.surface : c.background },
        focused && { outlineColor: c.accent, outlineWidth: 2 },
      ]}>
      <View style={[layout.fill, styles.details, stack && styles.stacked]}>
        <View style={[styles.column, !stack && layout.fill]}>
          <Text style={[type.value, { color: c.text }]} numberOfLines={stack ? undefined : 2}>{receipt.merchant}</Text>
          <Text style={[type.detail, { color: c.textSecondary }]}>{date}</Text>
        </View>
        <View style={[styles.column, stack ? styles.inline : styles.amount]}>
          <Text style={[type.value, type.numbers, styles.number, { color: c.text }]}>{receipt.total}</Text>
          {receipt.currency && <Text style={[type.caption, { color: c.textSecondary }]}>{receipt.currency}</Text>}
        </View>
      </View>
      <AppSymbol name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
        weight="semibold" size={14} tintColor={c.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: minTouch,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.compact,
    paddingVertical: 14,
  },
  separator: { borderTopWidth: StyleSheet.hairlineWidth },
  details: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  stacked: { flexDirection: 'column', gap: spacing.xs, alignItems: 'stretch' },
  column: { gap: 2 },
  amount: { alignItems: 'flex-end' },
  inline: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: spacing.sm },
  number: { fontWeight: '600', flexShrink: 1 },
});
