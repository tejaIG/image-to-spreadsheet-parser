import { Platform, StyleSheet, Text, View } from 'react-native';

import { FieldInput } from '@/components/FieldInput';
import type { FormValues } from '@/features/receipts/draft';
import type { FieldKey } from '@/features/receipts/types';
import type { FieldErrors } from '@/features/receipts/validation';
import { radius, spacing, useColors } from '@/theme';

const MONEY_KEYBOARD = Platform.select({ ios: 'numbers-and-punctuation', default: 'numeric' } as const);

type Props = {
  values: FormValues;
  errors: FieldErrors;
  warning: string | null;
  onChange: (key: FieldKey, text: string) => void;
};

/** The six editable receipt fields. Blank optional fields stay blank: nothing is prefilled. */
export function ReceiptFieldsForm({ values, errors, warning, onChange }: Props) {
  const c = useColors();
  const set = (key: FieldKey) => (text: string) => onChange(key, text);
  return (
    <>
      <FieldInput
        label="Merchant"
        value={values.merchant}
        onChangeText={set('merchant')}
        placeholder="Required"
        error={errors.merchant}
        autoCapitalize="words"
        maxLength={200}
      />
      <FieldInput
        label="Date"
        value={values.date}
        onChangeText={set('date')}
        placeholder="Optional"
        hint="YYYY-MM-DD"
        error={errors.date}
        keyboardType={MONEY_KEYBOARD}
        autoCorrect={false}
        maxLength={10}
      />
      <View style={styles.pair}>
        <FieldInput
          label="Subtotal"
          value={values.subtotal}
          onChangeText={set('subtotal')}
          placeholder="Optional"
          error={errors.subtotal}
          keyboardType={MONEY_KEYBOARD}
          autoCorrect={false}
        />
        <FieldInput
          label="Tax"
          value={values.tax}
          onChangeText={set('tax')}
          placeholder="Optional"
          error={errors.tax}
          keyboardType={MONEY_KEYBOARD}
          autoCorrect={false}
        />
      </View>
      <View style={styles.pair}>
        <FieldInput
          label="Total"
          value={values.total}
          onChangeText={set('total')}
          placeholder="Required"
          hint="Use a minus sign for a refund"
          error={errors.total}
          keyboardType={MONEY_KEYBOARD}
          autoCorrect={false}
        />
        <FieldInput
          label="Currency"
          value={values.currency}
          onChangeText={set('currency')}
          placeholder="Optional"
          hint="e.g. USD"
          error={errors.currency}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={3}
        />
      </View>
      {warning && (
        <Text style={[styles.warning, { color: c.warning, borderColor: c.warning }]} accessibilityLiveRegion="polite">
          ⚠︎ {warning}
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: spacing.md },
  warning: { fontSize: 15, lineHeight: 20, borderWidth: 1, borderRadius: radius.sm, padding: spacing.sm },
});
