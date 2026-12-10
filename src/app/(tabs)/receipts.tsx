// PLACEHOLDER: replaced by the history milestone (list, export CSV).
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { spacing, useColors } from '@/theme';

export default function ReceiptsScreen() {
  const c = useColors();
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: c.background }]}>
      <View style={styles.content}>
        <Text style={[styles.title, { color: c.text }]} accessibilityRole="header">
          Receipts
        </Text>
        <Text style={[styles.body, { color: c.textSecondary }]}>Your saved receipts will appear here.</Text>
        <Button title="Scan your first receipt" onPress={() => router.navigate('/')} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md },
  title: { fontSize: 34, fontWeight: '700' },
  body: { fontSize: 17 },
});
