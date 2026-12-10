import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { sweepStaleDraftImages } from '@/features/receipts/image';

export default function RootLayout() {
  const scheme = useColorScheme();

  useEffect(() => {
    sweepStaleDraftImages();
  }, []);

  return (
    <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="review" options={{ title: 'Review receipt', headerBackTitle: 'Back' }} />
        <Stack.Screen name="receipt/[id]" options={{ title: 'Edit receipt', headerBackTitle: 'Back' }} />
        <Stack.Screen name="privacy" options={{ title: 'Privacy & data', presentation: 'modal' }} />
      </Stack>
    </ThemeProvider>
  );
}
