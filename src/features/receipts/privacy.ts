import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import { Alert } from 'react-native';

export const PRIVACY_NOTICE =
  'Your receipt photo is sent to our processing service and AI provider to extract its details. ' +
  'This scanning service is for adults aged 18 or older. An anonymous scanning identity is created to prevent abuse. Saved receipt records stay on this device. ' +
  'Photos are processed by our AI provider under its data policies. Please avoid uploading documents with sensitive details. ' +
  'Review the results before saving.';

// Bump the suffix if the notice changes materially, so users see it again.
const ackFile = () => new File(Paths.document, 'privacy-notice-v2.ack');

let acceptedThisLaunch = false;

export function hasAcceptedPrivacyNotice(): boolean {
  if (acceptedThisLaunch) return true;
  try {
    return ackFile().exists;
  } catch {
    return false;
  }
}

function recordAcceptance(): void {
  acceptedThisLaunch = true;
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
