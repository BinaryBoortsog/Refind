import type {ScreenshotItem} from '@/types';

export function screenshotsAcceptedAtCommit(
  incoming: ScreenshotItem[],
  existing: ScreenshotItem[],
  allowDuplicates = false,
): ScreenshotItem[] {
  if (allowDuplicates) return incoming;
  const known = new Set(existing.map(item => item.fingerprint).filter(Boolean));
  return incoming.filter(item => {
    if (!item.fingerprint || !known.has(item.fingerprint)) {
      if (item.fingerprint) known.add(item.fingerprint);
      return true;
    }
    return false;
  });
}
