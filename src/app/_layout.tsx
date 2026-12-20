import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { getDatabase } from '@/db/database';
import { cleanExports } from '@/features/receipts/export';
import { sweepStaleDraftImages } from '@/features/receipts/image';
import { useColors } from '@/theme';

export default function RootLayout() {
  const scheme = useColorScheme();
  const c = useColors();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: {
      ...base.colors,
      background: c.background,
      card: c.background,
      text: c.text,
      border: c.border,
      primary: c.accent,
    },
  };

  useEffect(() => {
    sweepStaleDraftImages();
    cleanExports(); // removes app-owned CSV exports older than a day
    // Open the database and run migrations before any screen needs it.
    getDatabase().catch(() => {
      // Screens retry the open and show their own recoverable error.
    });
  }, []);

  return (
    <ThemeProvider value={theme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          headerTintColor: c.text,
          contentStyle: { backgroundColor: c.background },
        }}>
        <Stack.Screen name="(tabs)" options={{ title: 'Back', headerShown: false }} />
        <Stack.Screen name="review" options={{ title: 'Review receipt' }} />
        <Stack.Screen name="receipt/[id]" options={{ title: 'Edit receipt' }} />
        <Stack.Screen name="privacy" options={{ title: 'Privacy & data', presentation: 'modal' }} />
      </Stack>
    </ThemeProvider>
  );
}
