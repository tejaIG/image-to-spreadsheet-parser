import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { minTouch, radius, spacing, useColors } from '@/theme';

type Props = Omit<TextInputProps, 'style'> & {
  label: string;
  error?: string;
  hint?: string;
};

export function FieldInput({ label, error, hint, ...input }: Props) {
  const c = useColors();
  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: c.textSecondary }]} nativeID={`${label}-label`}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        placeholderTextColor={c.textSecondary}
        style={[
          styles.input,
          {
            color: c.text,
            backgroundColor: c.surface,
            borderColor: error ? c.danger : c.border,
            borderWidth: error ? 2 : StyleSheet.hairlineWidth,
          },
        ]}
        {...input}
      />
      {error ? (
        <Text style={[styles.message, { color: c.danger }]} accessibilityLiveRegion="polite">
          ⚠︎ {error}
        </Text>
      ) : hint ? (
        <Text style={[styles.message, { color: c.textSecondary }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: spacing.xs },
  label: { fontSize: 15, fontWeight: '500' },
  input: {
    minHeight: minTouch,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 17,
  },
  message: { fontSize: 13 },
});
