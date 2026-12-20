import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

// Android renders Material Symbols as text inside a fixed-size view. Keep the
// glyph inside its bounds when the system font scale changes.
export function AppSymbol({ size = 24, ...props }: ComponentProps<typeof SymbolView>) {
  const { fontScale } = useWindowDimensions();
  if (Platform.OS !== 'android') return <SymbolView {...props} size={size} />;
  return (
    <SymbolView
      {...props}
      size={size / fontScale}
      style={{ width: size + 2, height: size + 2, alignItems: 'center', justifyContent: 'center' }}
    />
  );
}
