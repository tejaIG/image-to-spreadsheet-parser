import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Keyboard, Platform, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppSymbol } from '@/components/AppSymbol';
import { Button } from '@/components/Button';
import { ReceiptRow } from '@/components/ReceiptRow';
import { TabScreen } from '@/components/TabScreen';
import { exportReceiptsCsv, type ExportDestination } from '@/features/receipts/export';
import { formatReceiptDate } from '@/features/receipts/format';
import { useReceipts } from '@/features/receipts/useReceipts';
import { layout, minTouch, radius, spacing, type, useColors, useLayout } from '@/theme';

export default function ReceiptsScreen() {
  const c = useColors();
  const { receipts, loading, error, refresh } = useReceipts();
  const [exporting, setExporting] = useState(false);

  const [search, setSearch] = useState('');
  const [focused, setFocused] = useState(false);
  const [shortViewport, setShortViewport] = useState(false);
  const searching = focused && shortViewport;
  const { compact } = useLayout();
  const query = search.trim().toLowerCase();
  const matches = query
    ? receipts.filter(({ merchant, date, currency, total }) =>
        [merchant, date, formatReceiptDate(date), currency, total].some((value) => value?.toLowerCase().includes(query)),
      )
    : receipts;

  const exportCsv = async (destination: ExportDestination) => {
    if (exporting) return;
    Keyboard.dismiss();
    setExporting(true);
    try {
      const result = await exportReceiptsCsv(destination);
      if (result === 'saved') {
        Alert.alert('CSV saved', 'All saved receipts were exported to the folder you chose.');
      }
    } catch (e) {
      Alert.alert("Couldn't export", e instanceof Error && e.message ? e.message : 'Please try again.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Try again', onPress: () => void exportCsv(destination) },
      ]);
    } finally {
      setExporting(false);
    }
  };

  const chooseExportDestination = () => {
    if (exporting) return;
    Keyboard.dismiss();
    if (Platform.OS !== 'android') {
      void exportCsv('share');
      return;
    }
    Alert.alert('Export receipts', 'Export all saved receipts as a CSV file.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Save to folder', onPress: () => void exportCsv('folder') },
      { text: 'Share CSV', onPress: () => void exportCsv('share') },
    ]);
  };

  const noun = receipts.length === 1 ? 'receipt' : 'receipts';
  const hasReceipts = !loading && !error && receipts.length > 0;
  return (
    <TabScreen>
      <View
        onLayout={({ nativeEvent }) => setShortViewport(nativeEvent.layout.height < 400)}
        style={[layout.column, layout.fill, searching && styles.searching]}>
        <View style={[layout.toolbar, styles.header, compact && styles.compact, searching && styles.hidden]}>
          <Text style={[type.title, { color: c.text }]} accessibilityRole="header">Receipts</Text>
          {hasReceipts && (
            <Button
              title={query ? 'Export all' : 'Export CSV'}
              variant="link"
              icon={{ ios: 'square.and.arrow.up', android: 'file_download', web: 'file_download' }}
              onPress={chooseExportDestination}
              loading={exporting}
              accessibilityHint="Exports all saved receipts as a spreadsheet file"
            />
          )}
        </View>
        {hasReceipts && (
          <View style={[styles.search, { backgroundColor: c.surface, borderColor: focused ? c.accent : 'transparent' }]}>
            <AppSymbol name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} size={18} tintColor={c.textSecondary} />
            <TextInput
              accessibilityLabel="Search receipts"
              placeholder={compact ? 'Search' : 'Search receipts'}
              selectionColor={c.accent}
              value={search}
              onChangeText={setSearch}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              returnKeyType="search"
              autoCorrect={false}
              autoCapitalize="none"
              style={[layout.fill, type.body, styles.input, { color: c.text }]}
              placeholderTextColor={c.textSecondary}
            />
            {!!search && (
              <Button
                title="Clear search"
                iconOnly
                variant="plain"
                icon={{ ios: 'xmark.circle', android: 'cancel', web: 'cancel' }}
                onPress={() => {
                  setSearch('');
                  Keyboard.dismiss();
                }}
              />
            )}
          </View>
        )}
        <FlatList
          data={hasReceipts ? matches : []}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.list}
          renderItem={({ item, index }) => <ReceiptRow receipt={item} first={index === 0} />}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={hasReceipts && (!searching || matches.length > 0) ? (
            <Text accessibilityLiveRegion="polite" style={[type.link, styles.count, searching && styles.tight, { color: c.textSecondary }]}>
              {query ? `${matches.length} of ${receipts.length} ${noun}` : `${receipts.length} saved ${noun}`}
            </Text>
          ) : undefined}
          ListEmptyComponent={
            <View style={[layout.centered, styles.empty, hasReceipts && styles.noResults, searching && styles.tightEmpty]}>
              {loading ? (
                <ActivityIndicator color={c.accent} accessibilityLabel="Loading receipts" />
              ) : error ? (
                <>
                  <Text style={[type.body, { color: c.text }]}>Couldn’t load your receipts.</Text>
                  <Button title="Try again" variant="secondary" onPress={() => void refresh()} />
                </>
              ) : hasReceipts ? (
                <>
                  {!searching && <AppSymbol name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} size={36} tintColor={c.muted} />}
                  <Text style={[type.heading, styles.center, { color: c.text }]}>No matching receipts</Text>
                  <Text style={[type.body, styles.center, { color: c.textSecondary }]}>
                    Try a merchant, date, currency or total.
                  </Text>
                  <Button title="Clear search" variant="link" onPress={() => setSearch('')} />
                </>
              ) : (
                <>
                  <AppSymbol name={{ ios: 'tray', android: 'inbox', web: 'inbox' }} size={44} tintColor={c.accent} />
                  <Text style={[type.heading, styles.center, { color: c.text }]}>No receipts yet</Text>
                  <Text style={[type.body, styles.center, { color: c.textSecondary }]}>
                    Save a receipt to find it here and export your records as a CSV file.
                  </Text>
                  <Button title="Go to Scan" variant="link" onPress={() => router.navigate('/')} />
                </>
              )}
            </View>
          }
        />
      </View>
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  hidden: { display: 'none' },
  searching: { paddingTop: spacing.sm },
  tight: { marginTop: spacing.sm, marginBottom: 0 },
  tightEmpty: { paddingVertical: spacing.md },
  header: { paddingTop: spacing.sm, paddingBottom: spacing.md },
  compact: { flexDirection: 'column', alignItems: 'flex-start', gap: 0 },
  search: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md,
    borderWidth: 1, borderRadius: radius.md, gap: spacing.sm,
  },
  input: { minHeight: minTouch, paddingVertical: spacing.sm },
  count: { marginTop: spacing.lg, marginBottom: spacing.xs },
  list: { flexGrow: 1, paddingBottom: spacing.xl },
  center: { textAlign: 'center', maxWidth: 296 },
  empty: { alignItems: 'center' },
  noResults: { justifyContent: 'flex-start', gap: spacing.sm },
});
