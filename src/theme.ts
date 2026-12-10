import { useColorScheme } from 'react-native';

/** Semantic design tokens. One accent colour (muted spreadsheet green). */
const palette = {
  light: {
    background: '#FFFFFF',
    surface: '#F2F2F7',
    text: '#000000',
    textSecondary: '#5C5F66',
    border: '#D1D1D6',
    accent: '#1E7A46',
    onAccent: '#FFFFFF',
    danger: '#C62828',
    warning: '#8A5A00',
  },
  dark: {
    background: '#000000',
    surface: '#1C1C1E',
    text: '#FFFFFF',
    textSecondary: '#AEB1B8',
    border: '#3A3A3C',
    accent: '#4CB07A',
    onAccent: '#000000',
    danger: '#FF6B6B',
    warning: '#F2C14E',
  },
} as const;

export type ThemeColors = { [K in keyof typeof palette.light]: string };

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const radius = { sm: 8, md: 12 } as const;
/** Minimum touch target (44pt iOS / 48dp Android design target). */
export const minTouch = 48;

export function useColors(): ThemeColors {
  return useColorScheme() === 'dark' ? palette.dark : palette.light;
}
