import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { FormScrollView } from '@/components/FormScrollView';
import { Button } from '@/components/Button';
import { ReceiptFieldsForm, type FormHandle } from '@/components/ReceiptFieldsForm';
import { getReceiptRepository } from '@/db/database';
import { fromFormValues, hasFormChanges, toFormValues, type FormValues } from '@/features/receipts/draft';
import { ReceiptNotFoundError } from '@/features/receipts/repository';
import type { FieldKey } from '@/features/receipts/types';
import { totalsWarning, validateForSave, type FieldErrors } from '@/features/receipts/validation';
import { layout, spacing, type, useColors } from '@/theme';

type Load = { state: 'loading' } | { state: 'missing' } | { state: 'failed' } | { state: 'ready' };

export default function EditReceiptScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [values, setValues] = useState<FormValues | null>(null);
  const [initial, setInitial] = useState<FormValues | null>(null);
  const dirty = !!values && !!initial && hasFormChanges(values, initial);
  const form = useRef<FormHandle>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState<'saving' | 'deleting' | null>(null);
  const [leaving, setLeaving] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    let active = true;
    getReceiptRepository()
      .then((repo) => repo.get(id))
      .then((receipt) => {
        if (!active) return;
        if (!receipt) return setLoad({ state: 'missing' });
        const saved = toFormValues(receipt);
        setInitial(saved);
        setValues(saved);
        setLoad({ state: 'ready' });
      })
      .catch(() => active && setLoad({ state: 'failed' }));
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (leaving) router.dismissTo('/receipts');
  }, [leaving]);

  usePreventRemove((dirty || busy !== null) && !leaving, ({ repeat }) => {
    if (busyRef.current) return;
    Alert.alert('Discard changes?', 'Your edits to this receipt will be lost.', [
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

  const run = async (kind: 'saving' | 'deleting', task: () => Promise<void>, failTitle: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(kind);
    try {
      await task();
      setLeaving(true);
    } catch (error) {
      if (error instanceof ReceiptNotFoundError) {
        Alert.alert('Receipt not found', 'It may have been deleted.');
        setLoad({ state: 'missing' });
      } else {
        Alert.alert(failTitle, 'Your details are still here. Please try again.');
      }
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  if (load.state !== 'ready' || !values) {
    return (
      <View style={[layout.column, layout.centered, { backgroundColor: c.background }]}>
        {load.state === 'loading' ? (
          <ActivityIndicator color={c.accent} accessibilityLabel="Loading receipt" />
        ) : (
          <>
            <Text style={[type.body, styles.message, { color: c.text }]}>
              {load.state === 'missing' ? 'This receipt no longer exists.' : "Couldn't open this receipt."}
            </Text>
            <Button title="Back to receipts" variant="secondary" onPress={() => router.dismissTo('/receipts')} />
          </>
        )}
      </View>
    );
  }

  const validation = validateForSave(fromFormValues(values));
  const errors: FieldErrors = showErrors ? validation.errors : {};

  const change = (key: FieldKey, text: string) => {
    if (busyRef.current) return;
    setValues((v) => (v ? { ...v, [key]: text } : v));
  };

  const save = () => {
    const result = validateForSave(fromFormValues(values));
    if (!result.ok) {
      setShowErrors(true);
      form.current?.focusError(result.errors);
      return;
    }
    void run('saving', async () => (await getReceiptRepository()).update(id, result.fields), "Couldn't save changes");
  };

  const confirmDelete = () => {
    Alert.alert('Delete this receipt?', 'It will be removed from this device. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void run('deleting', async () => (await getReceiptRepository()).remove(id), "Couldn't delete receipt"),
      },
    ]);
  };

  return (
    <FormScrollView contentContainerStyle={[layout.column, styles.form]}>
      <ReceiptFieldsForm
        ref={form}
        values={values}
        errors={errors}
        warning={totalsWarning(validation.fields)}
        disabled={busy !== null}
        onChange={change}
      />
      <View style={styles.actions}>
        <Button title="Save changes" onPress={save} loading={busy === 'saving'} disabled={!dirty || busy !== null} />
        <Button
          title="Delete receipt"
          variant="destructive"
          icon={{ ios: 'trash', android: 'delete', web: 'delete' }}
          onPress={confirmDelete}
          loading={busy === 'deleting'}
          disabled={busy !== null}
        />
      </View>
    </FormScrollView>
  );
}

const styles = StyleSheet.create({
  message: { textAlign: 'center' },
  form: { paddingTop: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxl },
  actions: { gap: spacing.sm },
});
