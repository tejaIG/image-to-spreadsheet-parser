import { Image } from 'expo-image';
import { router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Button } from '@/components/Button';
import { FieldInput } from '@/components/FieldInput';
import {
  createRequestTracker,
  fromFormValues,
  toFormValues,
  type FormValues,
} from '@/features/receipts/draft';
import { deleteDraftImage } from '@/features/receipts/image';
import { errorMessage, ParseError, parseReceipt, type ParseErrorCode } from '@/features/receipts/parser';
import { saveDraft } from '@/features/receipts/receipts';
import { EMPTY_FIELDS, type FieldKey } from '@/features/receipts/types';
import { totalsWarning, validateForSave, type FieldErrors } from '@/features/receipts/validation';
import { radius, spacing, useColors } from '@/theme';

type Phase = 'parsing' | 'failed' | 'form';

const MONEY_KEYBOARD = Platform.select({ ios: 'numbers-and-punctuation', default: 'numeric' } as const);

export default function ReviewScreen() {
  const c = useColors();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ draftId: string; imageUri: string; width: string; height: string; bytes: string }>();
  const { draftId, imageUri } = params;
  const image = useMemo(
    () => ({ uri: imageUri, width: Number(params.width), height: Number(params.height), bytes: Number(params.bytes) }),
    [imageUri, params.width, params.height, params.bytes],
  );

  const [phase, setPhase] = useState<Phase>('parsing');
  const [failure, setFailure] = useState<ParseErrorCode | null>(null);
  const [values, setValues] = useState<FormValues>(toFormValues(EMPTY_FIELDS));
  const [fromParser, setFromParser] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const [tracker] = useState(createRequestTracker);
  const controller = useRef<AbortController | null>(null);
  const savingRef = useRef(false);

  // Starts the draft's single active request. No synchronous state updates here.
  const runParse = useCallback(() => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const token = tracker.start();
    parseReceipt(image, { signal: abort.signal })
      .then((result) => {
        if (!tracker.isCurrent(token)) return; // canceled or superseded
        setValues(toFormValues(result.receipt));
        setFromParser(true);
        setPhase('form');
      })
      .catch((error: unknown) => {
        if (!tracker.isCurrent(token)) return;
        setFailure(error instanceof ParseError ? error.code : 'UNKNOWN');
        setPhase('failed');
      });
  }, [image, tracker]);

  useEffect(() => {
    runParse(); // phase starts as 'parsing'
    return () => {
      // Leaving the screen ends the draft: stop the request and remove the temp image.
      tracker.invalidate();
      controller.current?.abort();
      deleteDraftImage(imageUri);
    };
  }, [runParse, tracker, imageUri]);

  useEffect(() => {
    if (leaving) router.dismissTo('/receipts');
  }, [leaving]);

  const retry = () => {
    setPhase('parsing');
    setFailure(null);
    runParse();
  };

  const cancelParse = () => {
    tracker.invalidate();
    controller.current?.abort();
    setFailure('CANCELED');
    setPhase('failed');
  };

  const enterManually = () => {
    tracker.invalidate();
    controller.current?.abort();
    setFromParser(false);
    setPhase('form');
  };

  // Confirm before discarding a draft the user has edited.
  usePreventRemove(dirty && !leaving, ({ data }) => {
    Alert.alert('Discard this receipt?', 'Your changes will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  const fields = fromFormValues(values);
  const validation = validateForSave(fields);
  const errors: FieldErrors = showErrors ? validation.errors : {};
  const warning = totalsWarning(validation.fields);

  const update = (key: FieldKey) => (text: string) => {
    setValues((v) => ({ ...v, [key]: text }));
    setDirty(true);
  };

  const save = async () => {
    if (savingRef.current) return; // ignore repeated taps during the transaction
    const result = validateForSave(fromFormValues(values));
    if (!result.ok) {
      setShowErrors(true);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      await saveDraft(draftId, result.fields); // same draft id on retry → no duplicate
      deleteDraftImage(imageUri);
      setLeaving(true); // navigation happens in the effect below, after the prompt guard is off
    } catch {
      Alert.alert("Couldn't save receipt", 'Your details are still here. Please try again.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const placeholder = (required: boolean) => (fromParser ? 'Not found' : required ? 'Required' : 'Optional');

  const preview = (
    <Image
      source={{ uri: imageUri }}
      style={[styles.preview, { backgroundColor: c.surface }]}
      contentFit="contain"
      accessibilityLabel="Receipt photo"
    />
  );

  if (phase === 'parsing') {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {preview}
        <ActivityIndicator size="large" color={c.accent} accessibilityLabel="Reading your receipt" />
        <Text style={[styles.title, { color: c.text }]}>Reading your receipt…</Text>
        <Text style={[styles.body, { color: c.textSecondary }]}>Extracting the details.</Text>
        <Button title="Cancel" variant="plain" onPress={cancelParse} />
      </View>
    );
  }

  if (phase === 'failed' && failure) {
    const canRetry = !['CONFIG_ERROR', 'METHOD_NOT_ALLOWED', 'INVALID_IMAGE', 'UNSUPPORTED_IMAGE', 'IMAGE_TOO_LARGE'].includes(failure);
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {preview}
        <Text style={[styles.body, { color: c.text, textAlign: 'center' }]} accessibilityLiveRegion="polite">
          {errorMessage(failure)}
        </Text>
        <View style={styles.actions}>
          {canRetry && <Button title="Try again" onPress={retry} />}
          <Button title="Enter details manually" variant="secondary" onPress={enterManually} />
          <Button title="Choose another photo" variant="plain" onPress={() => router.back()} />
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: c.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}>
      <ScrollView
        contentContainerStyle={styles.form}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled">
        {preview}
        <FieldInput
          label="Merchant"
          value={values.merchant}
          onChangeText={update('merchant')}
          placeholder={placeholder(true)}
          error={errors.merchant}
          autoCapitalize="words"
          maxLength={200}
        />
        <FieldInput
          label="Date"
          value={values.date}
          onChangeText={update('date')}
          placeholder={placeholder(false)}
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
            onChangeText={update('subtotal')}
            placeholder={placeholder(false)}
            error={errors.subtotal}
            keyboardType={MONEY_KEYBOARD}
            autoCorrect={false}
          />
          <FieldInput
            label="Tax"
            value={values.tax}
            onChangeText={update('tax')}
            placeholder={placeholder(false)}
            error={errors.tax}
            keyboardType={MONEY_KEYBOARD}
            autoCorrect={false}
          />
        </View>
        <View style={styles.pair}>
          <FieldInput
            label="Total"
            value={values.total}
            onChangeText={update('total')}
            placeholder={placeholder(true)}
            hint="Use a minus sign for a refund"
            error={errors.total}
            keyboardType={MONEY_KEYBOARD}
            autoCorrect={false}
          />
          <FieldInput
            label="Currency"
            value={values.currency}
            onChangeText={update('currency')}
            placeholder={placeholder(false)}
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
        <Text style={[styles.body, { color: c.textSecondary }]}>Check the details before saving this receipt.</Text>
        <Button title="Save receipt" onPress={save} loading={saving} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: spacing.md },
  preview: { width: '100%', height: 200, borderRadius: radius.md },
  title: { fontSize: 20, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 20 },
  actions: { alignSelf: 'stretch', gap: spacing.sm },
  form: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  pair: { flexDirection: 'row', gap: spacing.md },
  warning: { fontSize: 15, lineHeight: 20, borderWidth: 1, borderRadius: radius.sm, padding: spacing.sm },
});
