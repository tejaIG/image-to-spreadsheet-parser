import { useImperativeHandle, useRef, type Ref } from 'react';
import { Keyboard, Platform, StyleSheet, Text, View, type TextInputInstance } from 'react-native';

import { FieldInput } from '@/components/FieldInput';
import type { FormValues } from '@/features/receipts/draft';
import { formatReceiptDate } from '@/features/receipts/format';
import type { FieldKey } from '@/features/receipts/types';
import { MERCHANT_MAX_LENGTH, normalizeDate, type FieldErrors } from '@/features/receipts/validation';
import { layout, spacing, type, useColors, useLayout } from '@/theme';

const MONEY_KEYBOARD = Platform.select({ ios: 'numbers-and-punctuation', default: 'numeric' } as const);

export type FormHandle = { focusError: (errors: FieldErrors) => void };

type Props = {
  ref?: Ref<FormHandle>;
  values: FormValues;
  errors: FieldErrors;
  warning: string | null;
  fromParser?: boolean;
  disabled?: boolean;
  onChange: (key: FieldKey, text: string) => void;
};

export function ReceiptFieldsForm({ ref, values, errors, warning, fromParser, disabled, onChange }: Props) {
  const c = useColors();
  const { compact } = useLayout();
  const merchantInput = useRef<TextInputInstance>(null);
  const dateInput = useRef<TextInputInstance>(null);
  const currencyInput = useRef<TextInputInstance>(null);
  const subtotalInput = useRef<TextInputInstance>(null);
  const taxInput = useRef<TextInputInstance>(null);
  const totalInput = useRef<TextInputInstance>(null);

  useImperativeHandle(ref, () => ({
    focusError(invalid) {
      const inputs = { merchant: merchantInput, date: dateInput, currency: currencyInput, subtotal: subtotalInput, tax: taxInput, total: totalInput };
      const first = (Object.keys(inputs) as FieldKey[]).find((key) => invalid[key]);
      if (!first) return;
      const input = inputs[first].current;
      if (Platform.OS === 'android' && input?.isFocused() && !Keyboard.isVisible()) {
        // Android's Back button hides the keyboard without blurring the field.
        input.blur();
        requestAnimationFrame(() => inputs[first].current?.focus());
      } else {
        input?.focus();
      }
    },
  }), []);

  const date = normalizeDate(values.date);
  const [, month, day] = values.date.split('-');
  const checkDate = fromParser && date.value && !date.error && Number(day) <= 12 && month !== day;

  const field = (key: FieldKey) => ({
    value: values[key],
    error: errors[key],
    onChangeText: (text: string) => onChange(key, text),
    autoCorrect: false,
    editable: !disabled,
    placeholder: fromParser ? 'Not found' : key === 'total' || key === 'merchant' ? 'Required' : 'Optional',
  });

  return (
    <View>
      <FieldInput
        {...field('merchant')}
        ref={merchantInput}
        multiline
        scrollEnabled={false}
        nextRef={dateInput}
        label="Merchant"
        prominent
        autoCapitalize="words"
        maxLength={MERCHANT_MAX_LENGTH}
      />
      <View style={[styles.metadata, !compact && styles.pair]}>
        <View style={!compact && layout.fill}>
          <FieldInput
            {...field('date')}
            ref={dateInput}
            nextRef={currencyInput}
            label="Date"
            hint="YYYY-MM-DD"
            keyboardType={Platform.OS === 'ios' ? MONEY_KEYBOARD : 'default'}
            maxLength={10}
          />
        </View>
        <View style={!compact && layout.fill}>
          <FieldInput
            {...field('currency')}
            ref={currencyInput}
            nextRef={subtotalInput}
            label="Currency"
            hint="E.g. USD or EUR"
            autoCapitalize="characters"
            maxLength={3}
          />
        </View>
      </View>
      {checkDate && (
        <Text style={[type.detail, styles.note, { color: c.warning }]} accessibilityLiveRegion="polite">
          Check that {formatReceiptDate(values.date)} matches the receipt.
        </Text>
      )}
      <View style={compact && styles.stacked}>
        <FieldInput {...field('subtotal')} ref={subtotalInput} nextRef={taxInput} label="Subtotal" amount keyboardType={MONEY_KEYBOARD} />
        <FieldInput {...field('tax')} ref={taxInput} nextRef={totalInput} label="Tax" amount keyboardType={MONEY_KEYBOARD} />
        <FieldInput
          {...field('total')}
          ref={totalInput}
          label="Total"
          amount
          prominent
          keyboardType={MONEY_KEYBOARD}
          hint="Use a minus sign for a refund."
        />
      </View>
      {warning && (
        <Text style={[type.detail, styles.note, { color: c.warning }]} accessibilityLiveRegion="polite">
          {warning}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  metadata: { marginTop: spacing.md },
  pair: { flexDirection: 'row', gap: spacing.md },
  stacked: { gap: spacing.md },
  note: { marginBottom: spacing.sm },
});
