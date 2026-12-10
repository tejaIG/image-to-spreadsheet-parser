import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import { Alert } from 'react-native';

export const PRIVACY_NOTICE =
  'Your receipt photo is sent to our processing service and AI provider to extract its details. ' +
  'Saved receipt records stay on this device. We do not intentionally retain your receipt photos ' +
  'on our own servers. Please avoid uploading documents with information you do not want processed. ' +
  'Review the results before saving.';

// Bump the suffix if the notice changes materially, so users see it again.
const ackFile = () => new File(Paths.document, 'privacy-notice-v1.ack');

export function hasAcceptedPrivacyNotice(): boolean {
  try {
    return ackFile().exists;
  } catch {
    return false;
  }
}

function recordAcceptance(): void {
  try {
    ackFile().create({ overwrite: true });
  } catch {
    // If the flag can't be stored the notice is simply shown again next time.
  }
}

/**
 * Call after an image is chosen and before the first upload.
 * Resolves true to continue; false means send nothing.
 */
export function confirmPrivacyNotice(): Promise<boolean> {
  if (hasAcceptedPrivacyNotice()) return Promise.resolve(true);
  return new Promise((resolve) => {
    Alert.alert(
      'Before your first scan',
      PRIVACY_NOTICE,
      [
        { text: 'Privacy details', onPress: () => { resolve(false); router.push('/privacy'); } },
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Continue', style: 'default', onPress: () => { recordAcceptance(); resolve(true); } },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
