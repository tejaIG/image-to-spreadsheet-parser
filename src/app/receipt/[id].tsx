// PLACEHOLDER: replaced by the history milestone (edit/delete saved receipt).
import { StyleSheet, Text, View } from 'react-native';

import { spacing, useColors } from '@/theme';

export default function EditReceiptScreen() {
  const c = useColors();
  return (
    <View style={[styles.flex, { backgroundColor: c.background }]}>
      <Text style={{ color: c.textSecondary }}>Receipt not found.</Text>
    </View>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1, padding: spacing.lg } });
