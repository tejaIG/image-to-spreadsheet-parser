// Capture flow for Home: pick → privacy notice (live mode) → prepare → open review.
import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';

import { deleteDraftImage, deletePickerCopy, ImagePrepError, pickImage, prepareImage, type ImageSource } from './image';
import { errorMessage, ParseError, parserConfigFromEnv } from './parser';
import { confirmPrivacyNotice } from './privacy';

function showPermissionDenied(canAskAgain: boolean) {
  const message = 'To scan a receipt, allow camera access. You can also choose a photo instead.';
  if (canAskAgain) {
    Alert.alert('Camera access needed', message);
    return;
  }
  Alert.alert('Camera access is off', message, [
    { text: 'Not now', style: 'cancel' },
    { text: 'Open Settings', onPress: () => void Linking.openSettings() },
  ]);
}

export function useCapture() {
  const [activeSource, setActiveSource] = useState<ImageSource | null>(null);
  const busyRef = useRef(false); // guards double taps before React re-renders

  const capture = useCallback(async (source: ImageSource) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setActiveSource(source);
    let pickedUri: string | null = null;
    let preparedUri: string | null = null;
    try {
      const picked = await pickImage(source);
      if (picked.status === 'canceled') return; // silent: no toast, no request
      if (picked.status === 'denied') return showPermissionDenied(picked.canAskAgain);

      pickedUri = picked.image.uri;
      let live = false;
      try {
        live = parserConfigFromEnv().mode === 'live';
      } catch {
        live = false; // misconfiguration is reported on the review screen
      }
      // Only remote scans need the notice; mock mode never sends the photo anywhere.
      if (live && !(await confirmPrivacyNotice())) return;

      const draftId = randomUUID();
      const image = await prepareImage(picked.image, draftId);
      preparedUri = image.uri;
      router.push({
        pathname: '/review',
        params: { draftId, width: String(image.width), height: String(image.height), bytes: String(image.bytes) },
      });
    } catch (error) {
      if (preparedUri) deleteDraftImage(preparedUri);
      const code = error instanceof ImagePrepError || error instanceof ParseError ? error.code : 'INVALID_IMAGE';
      Alert.alert("Couldn't use this photo", errorMessage(code));
    } finally {
      if (pickedUri) deletePickerCopy(pickedUri);
      busyRef.current = false;
      setActiveSource(null);
    }
  }, []);

  return { activeSource, capture };
}
