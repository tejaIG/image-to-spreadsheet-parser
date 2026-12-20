import { Redirect, router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { FormScrollView } from '@/components/FormScrollView';
import { Button } from '@/components/Button';
import { ReceiptPhoto } from '@/components/ReceiptPhoto';
import { ReceiptFieldsForm, type FormHandle } from '@/components/ReceiptFieldsForm';
import {
  createRequestTracker,
  fromFormValues,
  hasFormChanges,
  toFormValues,
  type FormValues,
} from '@/features/receipts/draft';
import { deleteDraftImage, readPreparedDraft, type PreparedImage } from '@/features/receipts/image';
import { errorMessage, ParseError, parseReceipt, parserConfigFromEnv, type ParseErrorCode } from '@/features/receipts/parser';
import { confirmPrivacyNotice } from '@/features/receipts/privacy';
import { saveDraft } from '@/features/receipts/receipts';
import { EMPTY_FIELDS, type FieldKey } from '@/features/receipts/types';
import { totalsWarning, validateForSave, type FieldErrors } from '@/features/receipts/validation';
import { layout, spacing, type, useColors, useLayout } from '@/theme';

type Phase = 'parsing' | 'failed' | 'form';

export default function ReviewScreen() {
  const { draftId, width, height } = useLocalSearchParams<{
    draftId: string; width: string; height: string;
  }>();
  const image = useMemo(() => readPreparedDraft(draftId, Number(width), Number(height)), [draftId, width, height]);
  if (!image) return <Redirect href="/" />;
  return <ReviewDraft key={draftId} draftId={draftId} image={image} />;
}

function ReviewDraft({ draftId, image }: { draftId: string; image: PreparedImage }) {
  const c = useColors();
  const { wide } = useLayout();
  const imageUri = image.uri;
  const [phase, setPhase] = useState<Phase>('parsing');
  const [failure, setFailure] = useState<ParseErrorCode | null>(null);
  const [values, setValues] = useState<FormValues>(toFormValues(EMPTY_FIELDS));
  const [fromParser, setFromParser] = useState(false);
  const [initial, setInitial] = useState(values);
  const dirty = hasFormChanges(values, initial);
  const form = useRef<FormHandle>(null);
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
    (async () => {
      if (parserConfigFromEnv().mode === 'live' && !(await confirmPrivacyNotice())) {
        throw new ParseError('CANCELED');
      }
      if (abort.signal.aborted) throw new ParseError('CANCELED');
      return parseReceipt(image, { signal: abort.signal });
    })()
      .then((result) => {
        if (!tracker.isCurrent(token)) return; // canceled or superseded
        const parsed = toFormValues(result.receipt);
        setInitial(parsed);
        setValues(parsed);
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
  usePreventRemove((dirty || saving) && !leaving, ({ repeat }) => {
    if (savingRef.current) return;
    Alert.alert('Discard this receipt?', 'Your changes will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          setInitial(values);
          repeat();
        },
      },
    ]);
  });

  const fields = fromFormValues(values);
  const validation = validateForSave(fields);
  const errors: FieldErrors = showErrors ? validation.errors : {};
  const warning = totalsWarning(validation.fields);

  const update = (key: FieldKey, text: string) => {
    if (savingRef.current) return;
    setValues((v) => ({ ...v, [key]: text }));
  };

  const save = async () => {
    if (savingRef.current) return; // ignore repeated taps during the transaction
    const result = validateForSave(fromFormValues(values));
    if (!result.ok) {
      setShowErrors(true);
      form.current?.focusError(result.errors);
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

  if (phase !== 'form') {
    const canRetry = failure && !['CONFIG_ERROR', 'METHOD_NOT_ALLOWED', 'INVALID_IMAGE', 'UNSUPPORTED_IMAGE', 'IMAGE_TOO_LARGE'].includes(failure);
    return (
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[layout.column, styles.status]}>
        <ReceiptPhoto image={image} mode="standalone" />
        {phase === 'parsing' ? (
          <>
            <View style={styles.progress}>
              <ActivityIndicator color={c.accent} />
              <Text style={[type.heading, styles.reading, { color: c.text }]} accessibilityLiveRegion="polite">Reading receipt…</Text>
            </View>
            <Button title="Cancel" variant="secondary" onPress={cancelParse} />
          </>
        ) : (
          <>
            <View style={styles.message} accessibilityRole="alert">
              <Text style={[type.heading, styles.center, { color: c.text }]}>
                {failure === 'CANCELED' ? 'Scan canceled' : 'Couldn’t finish scanning'}
              </Text>
              {failure !== 'CANCELED' && (
                <Text style={[type.body, styles.center, { color: c.textSecondary }]}>
                  {errorMessage(failure ?? 'UNKNOWN')}
                </Text>
              )}
            </View>
            <View style={styles.actions}>
              {canRetry && <Button title="Try again" onPress={retry} />}
              <Button title="Enter details manually" variant={canRetry ? 'secondary' : 'primary'} onPress={enterManually} />
              <Button title="Choose another photo" variant="plain" onPress={() => router.back()} />
            </View>
          </>
        )}
      </ScrollView>
    );
  }

  return (
    <FormScrollView contentContainerStyle={[layout.column, styles.form, wide && styles.split]}>
      <ReceiptPhoto image={image} mode={wide ? 'column' : 'inline'} />
      <View style={[styles.fields, wide && layout.fill]}>
        <ReceiptFieldsForm ref={form} values={values} errors={errors} warning={warning} fromParser={fromParser} disabled={saving} onChange={update} />
        <Button title="Save receipt" onPress={save} loading={saving} />
      </View>
    </FormScrollView>
  );
}

const styles = StyleSheet.create({
  status: { paddingTop: spacing.md, paddingBottom: spacing.xxl, gap: spacing.xl },
  reading: { flexShrink: 1 },
  progress: {
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    gap: spacing.compact,
  },
  message: { gap: spacing.sm },
  center: { textAlign: 'center' },
  actions: { gap: spacing.compact },
  form: { paddingTop: spacing.md, paddingBottom: spacing.xxl, gap: spacing.lg },
  split: { flexDirection: 'row', ...layout.wide, gap: spacing.xl, paddingTop: spacing.xl },
  fields: { gap: spacing.sm },
});
