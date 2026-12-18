import { router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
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
import { ReceiptFieldsForm } from '@/components/ReceiptFieldsForm';
import { getReceiptRepository } from '@/db/database';
import { fromFormValues, toFormValues, type FormValues } from '@/features/receipts/draft';
import { ReceiptNotFoundError } from '@/features/receipts/repository';
import type { FieldKey } from '@/features/receipts/types';
import { totalsWarning, validateForSave, type FieldErrors } from '@/features/receipts/validation';
import { spacing, useColors } from '@/theme';

type Load = { state: 'loading' } | { state: 'missing' } | { state: 'failed' } | { state: 'ready' };

export default function EditReceiptScreen() {
  const c = useColors();
  const navigation = useNavigation();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [values, setValues] = useState<FormValues | null>(null);
  const [dirty, setDirty] = useState(false);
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
        setValues(toFormValues(receipt));
        setLoad({ state: 'ready' });
      })
      .catch(() => active && setLoad({ state: 'failed' }));
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (leaving) router.back();
  }, [leaving]);

  usePreventRemove(dirty && !leaving, ({ data }) => {
    Alert.alert('Discard changes?', 'Your edits to this receipt will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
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
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {load.state === 'loading' ? (
          <ActivityIndicator color={c.accent} accessibilityLabel="Loading receipt" />
        ) : (
          <>
            <Text style={[styles.body, { color: c.text }]}>
              {load.state === 'missing' ? 'This receipt no longer exists.' : "Couldn't open this receipt."}
            </Text>
            <Button title="Back to receipts" variant="secondary" onPress={() => router.back()} />
          </>
        )}
      </View>
    );
  }

  const validation = validateForSave(fromFormValues(values));
  const errors: FieldErrors = showErrors ? validation.errors : {};

  const change = (key: FieldKey, text: string) => {
    setValues((v) => (v ? { ...v, [key]: text } : v));
    setDirty(true);
  };

  const save = () => {
    const result = validateForSave(fromFormValues(values));
    if (!result.ok) {
      setShowErrors(true);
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
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: c.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}>
      <ScrollView
        contentContainerStyle={styles.form}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled">
        <ReceiptFieldsForm
          values={values}
          errors={errors}
          warning={totalsWarning(validation.fields)}
          onChange={change}
        />
        <Button title="Save changes" onPress={save} loading={busy === 'saving'} disabled={busy !== null} />
        <Button
          title="Delete receipt"
          variant="destructive"
          onPress={confirmDelete}
          loading={busy === 'deleting'}
          disabled={busy !== null}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: spacing.md },
  body: { fontSize: 17, textAlign: 'center' },
  form: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
});
