import { NativeTabs } from 'expo-router/native-tabs';
import { Platform } from 'react-native';

import { useColors } from '@/theme';

export default function TabsLayout() {
  const c = useColors();
  return (
    <NativeTabs
      tintColor={c.accent}
      backgroundColor={c.background}
      indicatorColor={c.indicator}
      iconColor={Platform.OS === 'android' ? { default: c.textSecondary, selected: c.accent } : undefined}
      labelStyle={Platform.OS === 'android' ? {
        default: { color: c.textSecondary, fontWeight: '500' },
        selected: { color: c.accent, fontWeight: '600' },
      } : undefined}>
      <NativeTabs.Trigger name="index" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Label>Scan</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="doc.text.viewfinder" md="document_scanner" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="receipts" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Label>Receipts</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="list.bullet.rectangle" md="receipt_long" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
