import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { ReceiptRow } from '@/components/ReceiptRow';
import { useCapture } from '@/features/receipts/useCapture';
import { useReceipts } from '@/features/receipts/useReceipts';
import { minTouch, spacing, useColors } from '@/theme';

export default function HomeScreen() {
  const c = useColors();
  const { busy, capture } = useCapture();
  const { receipts } = useReceipts(3);

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: c.background }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topBar}>
          <Text style={[styles.appName, { color: c.text }]} accessibilityRole="header">
            ReceiptSheet
          </Text>
          <Pressable
            onPress={() => router.push('/privacy')}
            accessibilityRole="button"
            accessibilityLabel="Privacy and help"
            hitSlop={8}
            style={styles.infoButton}>
            <SymbolView name={{ ios: 'info.circle', android: 'info' }} tintColor={c.accent} size={24} />
          </Pressable>
        </View>

        <Text style={[styles.headline, { color: c.text }]}>Turn receipts into spreadsheets in seconds.</Text>
        <Text style={[styles.body, { color: c.textSecondary }]}>
          {"Take a photo or upload a receipt. We'll extract the details for you."}
        </Text>

        <View style={styles.icon} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <SymbolView name={{ ios: 'doc.text.viewfinder', android: 'receipt_long' }} tintColor={c.accent} size={72} />
        </View>

        <View style={styles.actions}>
          <Button
            title={busy ? 'Preparing photo…' : 'Scan receipt'}
            onPress={() => capture('camera')}
            disabled={busy}
            accessibilityHint="Opens the camera"
          />
          <Button
            title="Choose photo"
            variant="secondary"
            onPress={() => capture('library')}
            disabled={busy}
            accessibilityHint="Opens your photo library"
          />
        </View>

        <View style={styles.recentHeader}>
          <Text style={[styles.sectionTitle, { color: c.text }]} accessibilityRole="header">
            Recent receipts
          </Text>
          {receipts.length > 0 && (
            <Pressable onPress={() => router.navigate('/receipts')} accessibilityRole="link" hitSlop={8}>
              <Text style={[styles.link, { color: c.accent }]}>View all</Text>
            </Pressable>
          )}
        </View>
        {receipts.length === 0 ? (
          <Text style={[styles.body, { color: c.textSecondary }]}>Your saved receipts will appear here.</Text>
        ) : (
          receipts.map((r) => (
            <ReceiptRow
              key={r.id}
              receipt={r}
              onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: r.id } })}
            />
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  appName: { fontSize: 17, fontWeight: '600' },
  infoButton: { minWidth: minTouch, minHeight: minTouch, alignItems: 'flex-end', justifyContent: 'center' },
  headline: { fontSize: 28, fontWeight: '700', lineHeight: 34 },
  body: { fontSize: 17, lineHeight: 22 },
  icon: { alignItems: 'center', paddingVertical: spacing.lg },
  actions: { gap: spacing.sm + 4 },
  recentHeader: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: { fontSize: 20, fontWeight: '600' },
  link: { fontSize: 17 },
});
