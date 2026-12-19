import type { PropsWithChildren } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SafeAreaView as NativeSafeAreaView } from 'react-native-screens/experimental';

import { layout, useColors } from '@/theme';

// Measure the viewport above the native tab bar so centered content doesn't scroll by the bar height.
export function TabScreen({ children }: PropsWithChildren) {
  const c = useColors();
  return (
    <NativeSafeAreaView style={[layout.fill, { backgroundColor: c.background }]} edges={{ bottom: true }}>
      <SafeAreaView style={layout.fill} edges={['top', 'left', 'right']}>
        {children}
      </SafeAreaView>
    </NativeSafeAreaView>
  );
}
