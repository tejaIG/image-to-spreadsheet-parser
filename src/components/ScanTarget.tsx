import { Image } from 'expo-image';
import { useColorScheme } from 'react-native';

import { useLayout } from '@/theme';

export function ScanTarget({ firstScan }: { firstScan: boolean }) {
  const dark = useColorScheme() === 'dark';
  const { short } = useLayout();
  const height = firstScan ? 234 : short ? 152 : 202;

  return (
    <Image
      accessible={false}
      source={dark ? require('@/assets/images/scanner-dark.png') : require('@/assets/images/scanner.png')}
      style={{ height, width: '100%' }}
      contentFit="contain"
    />
  );
}
