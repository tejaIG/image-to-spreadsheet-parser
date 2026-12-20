import { useContext, useRef, useState, type Ref, type RefObject } from 'react';
import { StyleSheet, Text, TextInput, View, type ViewInstance, type TextInputInstance, type TextInputProps } from 'react-native';

import { FocusedField } from '@/components/FormScrollView';
import { minTouch, radius, spacing, type, useColors, useLayout } from '@/theme';

type Props = Omit<TextInputProps, 'style' | 'onFocus' | 'onBlur'> & {
  ref?: Ref<TextInputInstance>;
  nextRef?: RefObject<TextInputInstance | null>;
  label: string;
  error?: string;
  hint?: string;
  amount?: boolean;
  prominent?: boolean;
};

export function FieldInput({ label, error, hint, amount, prominent, nextRef, ...input }: Props) {
  const c = useColors();
  const { compact } = useLayout();
  const [focused, setFocused] = useState(false);
  const field = useRef<ViewInstance>(null);
  const reportFocus = useContext(FocusedField);
  const inline = amount && !compact;
  const highlight = error ? c.danger : focused ? c.accent : undefined;
  const labelColor = highlight ?? (inline ? c.text : c.textSecondary);
  return (
    <View ref={field} collapsable={false}>
      <View style={inline ? styles.inline : styles.column}>
        <Text style={[inline ? (prominent ? type.heading : type.body) : type.link, { color: labelColor }]}>
          {label}
        </Text>
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          onFocus={() => { setFocused(true); reportFocus(field.current); }}
          onBlur={() => { setFocused(false); reportFocus(null); }}
          placeholderTextColor={c.textSecondary}
          selectionColor={c.accent}
          returnKeyType={nextRef ? 'next' : 'done'}
          submitBehavior={nextRef ? 'submit' : 'blurAndSubmit'}
          onSubmitEditing={() => nextRef?.current?.focus()}
          style={[
            styles.input,
            prominent && input.value ? type.heading : type.value,
            amount && type.numbers,
            inline ? styles.amount : [styles.box, { backgroundColor: c.surface, borderColor: highlight ?? 'transparent' }],
            { color: c.text },
          ]}
          {...input}
        />
      </View>
      {inline && <View style={[styles.rule, { backgroundColor: highlight ?? c.border, transform: [{ scaleY: highlight ? 2 : 1 }] }]} />}
      {(hint || error) && (
        <View style={styles.feedback}>
          {error ? (
            <Text style={[type.detail, { color: c.danger }]} accessibilityRole="alert" accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : focused && <Text style={[type.detail, { color: c.textSecondary }]}>{hint}</Text>}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { gap: spacing.sm },
  inline: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
  input: { minHeight: minTouch, paddingVertical: spacing.sm, paddingHorizontal: 0 },
  box: { paddingHorizontal: spacing.compact, borderRadius: radius.md - 3, borderWidth: 1.5, textAlignVertical: 'center' },
  amount: { flex: 1, textAlign: 'right' },
  rule: { height: 1 },
  feedback: { minHeight: spacing.lg, paddingTop: spacing.xs },
});
