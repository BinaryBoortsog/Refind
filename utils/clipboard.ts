import RefindScreenshotMonitor from '@/modules/refind-screenshot-monitor';

export async function copyToClipboard(text: string): Promise<boolean> {
  const value = text.trim();
  if (!value) return false;
  try {
    if (typeof RefindScreenshotMonitor?.copyText === 'function') {
      return await RefindScreenshotMonitor.copyText(value);
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}
