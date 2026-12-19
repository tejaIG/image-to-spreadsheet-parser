import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { ReceiptRow } from '@/components/ReceiptRow';
import { ScanTarget } from '@/components/ScanTarget';
import { TabScreen } from '@/components/TabScreen';
import { useCapture } from '@/features/receipts/useCapture';
import { useReceipts } from '@/features/receipts/useReceipts';
import { layout, spacing, type, useColors, useLayout } from '@/theme';

export default function HomeScreen() {
  const c = useColors();
  const { wide, short, compact } = useLayout();
  const { activeSource, capture } = useCapture();
  const { receipts, loading, error, refresh } = useReceipts(3);
  const empty = !loading && !error && !receipts.length;

  return (
    <TabScreen>
      <ScrollView contentContainerStyle={[layout.column, styles.page, wide && styles.wide]}>
        <View style={layout.toolbar}>
          <View style={styles.brand}>
            <Image source={require('@/assets/images/mark.png')} style={styles.mark} tintColor={c.accent} />
            <Text style={[styles.name, { color: c.text }]} maxFontSizeMultiplier={1.3} accessibilityRole="header">
              ReceiptSheet
            </Text>
          </View>
          <Button
            title="Privacy and data"
            variant="plain"
            icon={{ ios: 'info.circle', android: 'info', web: 'info' }}
            iconOnly
            onPress={() => router.push('/privacy')}
          />
        </View>
        <View style={[styles.content, short && styles.short, wide && !empty && styles.split, empty && styles.firstScan]}>
          <View style={[styles.capture, wide && !empty && styles.captureColumn]}>
            <ScanTarget firstScan={empty} />
            {empty && (
              <View style={styles.intro}>
                <Text style={[type.title, styles.center, { color: c.text }]} accessibilityRole="header">Scan your first receipt</Text>
                <Text style={[type.body, styles.center, { color: c.textSecondary }]}>
                  Check the details from your photo before saving. Export your receipts to CSV anytime.
                </Text>
              </View>
            )}
            <Button
              title="Scan receipt"
              icon={{ ios: 'camera.fill', android: 'photo_camera', web: 'photo_camera' }}
              onPress={() => capture('camera')}
              disabled={!!activeSource}
              loading={activeSource === 'camera'}
              accessibilityHint="Opens the camera"
            />
            <Button
              title="Choose photo"
              variant="secondary"
              icon={{ ios: 'photo.on.rectangle', android: 'photo_library', web: 'photo_library' }}
              onPress={() => capture('library')}
              disabled={!!activeSource}
              loading={activeSource === 'library'}
              accessibilityHint="Opens your photo library"
            />
          </View>
          {!empty && (
            <View style={wide && layout.fill}>
              <View style={[layout.toolbar, compact && styles.compact]}>
                <Text style={[type.heading, { color: c.text }]} accessibilityRole="header">Recent receipts</Text>
                {receipts.length > 0 && <Button title="View all" variant="link" onPress={() => router.navigate('/receipts')} />}
              </View>
              {loading ? (
                <ActivityIndicator color={c.accent} accessibilityLabel="Loading recent receipts" />
              ) : error ? (
                <>
                  <Text style={[type.body, { color: c.textSecondary }]}>Couldn’t load recent receipts.</Text>
                  <Button title="Try again" variant="link" onPress={() => void refresh()} />
                </>
              ) : (
                receipts.map((receipt, index) => <ReceiptRow key={receipt.id} receipt={receipt} first={index === 0} />)
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingTop: spacing.sm, paddingBottom: spacing.lg },
  wide: { ...layout.wide, paddingHorizontal: spacing.xxl, paddingTop: spacing.lg },
  brand: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexShrink: 1, marginLeft: -3 },
  mark: { width: 30, height: 30 },
  name: { fontSize: 25, lineHeight: 32, fontWeight: '700', letterSpacing: -0.8, flexShrink: 1 },
  content: { paddingTop: spacing.compact, gap: spacing.lg },
  short: { paddingTop: spacing.xs, gap: spacing.md },
  split: { flexDirection: 'row', gap: spacing.xxl, paddingTop: spacing.xxl },
  firstScan: { flexGrow: 1, justifyContent: 'center', paddingBottom: spacing.sm },
  capture: { width: '100%', maxWidth: 416, gap: spacing.compact, alignSelf: 'center' },
  intro: { gap: spacing.sm, marginBottom: spacing.md, alignItems: 'center' },
  center: { textAlign: 'center', maxWidth: 336 },
  captureColumn: { width: '42%', alignSelf: 'flex-start' },
  compact: { flexWrap: 'wrap', rowGap: 0 },
});
