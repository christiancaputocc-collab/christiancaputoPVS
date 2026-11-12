import { parseLotAndExpirationFromLabelText, type LabelTextRead } from '@pvs/shared';
import { extractTextFromImage, isSupported } from 'expo-text-extractor';

/**
 * PVS-028d addendum §2 (INV-4b, phone only): on-device text recognition of a label photo
 * (Apple Vision on iOS, ML Kit on Android via expo-text-extractor; no network, no keys), then the
 * shared parser. Expo web has no recognizer: returns {} and staff type the fields.
 * Never throws; an unreadable photo is just an empty read.
 */
export async function readLabelPhoto(uri: string): Promise<LabelTextRead> {
  if (!isSupported) return {};
  try {
    const lines = await extractTextFromImage(uri);
    return parseLotAndExpirationFromLabelText(lines);
  } catch {
    return {};
  }
}
