import { useState, type ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { AppSymbol } from '@/components/AppSymbol';
import { minTouch, radius, spacing, type, useColors } from '@/theme';

type Props = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'plain' | 'destructive' | 'link';
  icon?: ComponentProps<typeof AppSymbol>['name'];
  iconOnly?: boolean;
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
};

export function Button({
  title, onPress, variant = 'primary', icon, iconOnly, disabled, loading, accessibilityHint,
}: Props) {
  const c = useColors();
  const [focused, setFocused] = useState(false);
  const inactive = Boolean(disabled || loading);
  const colors = {
    primary: { backgroundColor: c.accent, color: c.onAccent },
    secondary: { backgroundColor: c.surface, color: c.text },
    plain: { backgroundColor: 'transparent', color: c.text },
    link: { backgroundColor: 'transparent', color: c.accent },
    destructive: { backgroundColor: 'transparent', color: c.danger },
  };
  const subdued = variant === 'link' || variant === 'destructive';
  const { color, backgroundColor } = disabled && !loading
    ? { backgroundColor: c.surface, color: c.textSecondary }
    : colors[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: !!loading }}
      disabled={inactive}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        variant === 'link' && styles.link,
        iconOnly && styles.icon,
        { backgroundColor, opacity: pressed ? 0.68 : 1 },
        focused && { outlineColor: c.accent, outlineWidth: 2, outlineOffset: 2 },
      ]}>
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          {icon && <AppSymbol name={icon} tintColor={color} weight="medium" size={iconOnly ? 23 : subdued ? 17 : 21} />}
          {!iconOnly && (
            <Text style={[subdued ? type.link : type.action, styles.label, { color }]}>
              {title}
            </Text>
          )}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 54,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.compact,
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: { minHeight: minTouch, minWidth: minTouch, paddingHorizontal: 0, paddingVertical: spacing.sm, flexShrink: 1 },
  icon: { width: minTouch, height: minTouch, paddingHorizontal: 0, marginHorizontal: -spacing.compact },
  label: { textAlign: 'center', flexShrink: 1 },
});
