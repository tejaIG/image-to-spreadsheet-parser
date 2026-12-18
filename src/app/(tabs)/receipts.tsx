import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SafeAreaView as NativeSafeAreaView } from 'react-native-screens/experimental';

import { Button } from '@/components/Button';
import { ReceiptRow } from '@/components/ReceiptRow';
import { exportReceiptsCsv } from '@/features/receipts/export';
import { useReceipts } from '@/features/receipts/useReceipts';
import { spacing, useColors } from '@/theme';

export default function ReceiptsScreen() {
  const c = useColors();
  const { receipts, loading, error, refresh } = useReceipts();
  const [exporting, setExporting] = useState(false);

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await exportReceiptsCsv();
    } catch (e) {
      Alert.alert("Couldn't export", e instanceof Error && e.message ? e.message : 'Please try again.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Try again', onPress: () => void exportCsv() },
      ]);
    } finally {
      setExporting(false);
    }
  };

  const header = (
    <View style={styles.titleRow}>
      <Text style={[styles.title, { color: c.text }]} accessibilityRole="header">
        Receipts
      </Text>
      {receipts.length > 0 && (
        <Text style={[styles.count, { color: c.textSecondary }]} accessibilityLabel={`${receipts.length} saved`}>
          ({receipts.length})
        </Text>
      )}
    </View>
  );

  let body;
  if (loading) {
    body = <ActivityIndicator color={c.accent} accessibilityLabel="Loading receipts" />;
  } else if (error) {
    body = (
      <View style={styles.empty}>
        <Text style={[styles.body, { color: c.text }]}>{"Couldn't load your receipts."}</Text>
        <Button title="Try again" variant="secondary" onPress={() => void refresh()} />
      </View>
    );
  } else if (receipts.length === 0) {
    body = (
      <View style={styles.empty}>
        <Text style={[styles.body, { color: c.textSecondary }]}>Your saved receipts will appear here.</Text>
        <Button title="Scan your first receipt" onPress={() => router.navigate('/')} />
      </View>
    );
  }

  return (
    <NativeSafeAreaView style={[styles.flex, { backgroundColor: c.background }]} edges={{ bottom: true }}>
      <SafeAreaView style={styles.flex} edges={['top', 'left', 'right']}>
        {body ? (
          <View style={styles.content}>
            {header}
            {body}
          </View>
        ) : (
          <>
            <FlatList
              data={receipts}
              keyExtractor={(r) => r.id}
              ListHeaderComponent={header}
              contentContainerStyle={styles.list}
              renderItem={({ item }) => (
                <ReceiptRow
                  receipt={item}
                  onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: item.id } })}
                />
              )}
            />
            <View style={[styles.footer, { borderColor: c.border, backgroundColor: c.background }]}>
              <Button
                title="Export CSV"
                onPress={() => void exportCsv()}
                loading={exporting}
                accessibilityHint="Shares all saved receipts as a spreadsheet file"
              />
            </View>
          </>
        )}
      </SafeAreaView>
    </NativeSafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, paddingTop: spacing.lg, paddingBottom: spacing.sm },
  title: { fontSize: 34, fontWeight: '700' },
  count: { fontSize: 17 },
  empty: { gap: spacing.md },
  body: { fontSize: 17, lineHeight: 22 },
  footer: { padding: spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
});
