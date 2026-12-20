import { StyleSheet, useColorScheme, useWindowDimensions } from 'react-native';

const palette = {
  light: {
    background: '#FAFBFA',
    surface: '#EBEFED',
    text: '#131C19',
    textSecondary: '#596760',
    border: '#D8DFDB',
    accent: '#007456',
    onAccent: '#FFFFFF',
    danger: '#B92E32',
    warning: '#895409',
    muted: '#73827A',
    indicator: '#D5F2E7',
  },
  dark: {
    background: '#101413',
    surface: '#212825',
    text: '#F6F8F7',
    textSecondary: '#A5B1AB',
    border: '#323B37',
    accent: '#64E6B5',
    onAccent: '#073426',
    danger: '#FF928F',
    warning: '#F3C379',
    muted: '#899B92',
    indicator: '#193F33',
  },
} as const;

export const spacing = { xs: 4, sm: 8, compact: 12, md: 16, lg: 24, xl: 32, xxl: 48 } as const;
export const radius = { sm: 8, md: 15 } as const;
export const minTouch = 48;
export const type = StyleSheet.create({
  title: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.75 },
  heading: { fontSize: 21, lineHeight: 27, fontWeight: '700', letterSpacing: -0.45 },
  body: { fontSize: 16, lineHeight: 24 },
  value: { fontSize: 17, lineHeight: 23, fontWeight: '500', letterSpacing: -0.2 },
  action: { fontSize: 17, lineHeight: 23, fontWeight: '600', letterSpacing: -0.2 },
  link: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  detail: { fontSize: 14, lineHeight: 20 },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  numbers: { fontVariant: ['tabular-nums'] },
});

export const layout = StyleSheet.create({
  fill: { flex: 1 },
  wide: { maxWidth: 1000 },
  column: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.lg },
  centered: { flexGrow: 1, justifyContent: 'center', gap: spacing.md, paddingVertical: spacing.xl },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
});

export function useColors() {
  return useColorScheme() === 'dark' ? palette.dark : palette.light;
}

export function useLayout() {
  const { width, height, fontScale } = useWindowDimensions();
  const readableWidth = width / Math.max(1, fontScale);
  return { short: height < 800, wide: readableWidth >= 720, compact: readableWidth < 350 };
}
