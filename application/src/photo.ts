// Turns a picked photo into a small JPEG that fits inside one Firestore document.
import { Alert } from 'react-native';
import * as Device from 'expo-device';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { AppError, LIMITS } from './backend/types.ts';

const TOO_LARGE = 'That photo is too large. Try another.';

/** A photo file as a small base64 JPEG. Throws an AppError when it can't be made small enough. */
export async function shrinkPhoto(uri: string): Promise<string> {
  for (const [width, compress] of [[900, 0.6], [700, 0.5], [520, 0.45]] as const) {
    const ref = await ImageManipulator.manipulate(uri).resize({ width }).renderAsync();
    const out = await ref.saveAsync({ compress, format: SaveFormat.JPEG, base64: true });
    if (out.base64 && out.base64.length <= LIMITS.photo) return out.base64;
  }
  throw new AppError(TOO_LARGE);
}

/**
 * Opens the camera or the photo library. Returns base64 JPEG, or null when nothing was picked.
 * Throws Error('camera-permission') when camera access is off, and an AppError when the photo
 * can't be made small enough. The iOS Simulator has no camera, so it opens the library there.
 */
export async function pickPhoto(source: 'camera' | 'library'): Promise<string | null> {
  const camera = source === 'camera' && Device.isDevice;
  if (camera) {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error('camera-permission');
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, allowsEditing: true, aspect: [4, 3] };
  const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets[0]) return null;
  return shrinkPhoto(result.assets[0].uri);
}

/** pickPhoto, pointing to the Settings app when camera access is off. */
export async function choosePhoto(source: 'camera' | 'library'): Promise<string | null> {
  try {
    return await pickPhoto(source);
  } catch (e) {
    if (e instanceof Error && e.message === 'camera-permission') {
      Alert.alert('Camera access', 'Turn on camera access for Wellspring in the Settings app to take a photo here.');
      return null;
    }
    throw e;
  }
}

/** A small square picture for a profile or a group, as base64 JPEG, or null when nothing was picked. */
export async function pickAvatar(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsEditing: true, aspect: [1, 1] });
  if (result.canceled || !result.assets[0]) return null;
  for (const [width, compress] of [[200, 0.6], [160, 0.5], [120, 0.45]] as const) {
    const ref = await ImageManipulator.manipulate(result.assets[0].uri).resize({ width, height: width }).renderAsync();
    const out = await ref.saveAsync({ compress, format: SaveFormat.JPEG, base64: true });
    if (out.base64 && out.base64.length <= LIMITS.avatar) return out.base64;
  }
  throw new AppError(TOO_LARGE);
}
