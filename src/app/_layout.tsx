import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { getDatabase } from '@/db/database';
import { cleanExports } from '@/features/receipts/export';
import { sweepStaleDraftImages } from '@/features/receipts/image';

export default function RootLayout() {
  const scheme = useColorScheme();

  useEffect(() => {
    sweepStaleDraftImages();
    cleanExports(); // removes app-owned CSV exports older than a day
    // Open the database and run migrations before any screen needs it.
    getDatabase().catch(() => {
      // Screens retry the open and show their own recoverable error.
    });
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
