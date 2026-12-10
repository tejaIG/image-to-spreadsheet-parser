import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { minTouch, radius, spacing, useColors } from '@/theme';

type Props = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'plain' | 'destructive';
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
};

export function Button({ title, onPress, variant = 'primary', disabled, loading, accessibilityHint }: Props) {
  const c = useColors();
  const inactive = disabled || loading;
  const background = variant === 'primary' ? c.accent : variant === 'secondary' ? c.surface : 'transparent';
  const color =
    variant === 'primary' ? c.onAccent : variant === 'destructive' ? c.danger : c.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: background, opacity: inactive ? 0.5 : pressed ? 0.75 : 1 },
      ]}>
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <Text style={[styles.label, { color }]}>{title}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: minTouch,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  label: { fontSize: 17, fontWeight: '600' },
});
