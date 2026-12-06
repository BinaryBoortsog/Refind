import {Platform} from 'react-native';
import RefindScreenshotMonitor from '@/modules/refind-screenshot-monitor';

/**
 * Runs on-device ML Kit text recognition when available (Android native build).
 * Returns an empty string when unsupported or if OCR fails so screenshot import never blocks.
 */
export async function recognizeTextOnDevice(uri: string): Promise<string> {
  if (Platform.OS !== 'android' || !uri) return '';
  const recognizeText = RefindScreenshotMonitor?.recognizeText;
  if (typeof recognizeText !== 'function') return '';
  try {
    const text = await recognizeText(uri);
    return typeof text === 'string' ? text.trim() : '';
  } catch {
    return '';
  }
}
