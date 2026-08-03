export type AndroidPermissionGrants = {
  readExternalStorage?: boolean;
  readMediaImages?: boolean;
  readMediaVisualUserSelected?: boolean;
};

export type PhotoAccess = 'full' | 'partial' | 'denied';

export function resolveAndroidPhotoAccess(apiLevel: number, grants: AndroidPermissionGrants): PhotoAccess {
  if (apiLevel >= 34) {
    if (grants.readMediaImages) return 'full';
    if (grants.readMediaVisualUserSelected) return 'partial';
    return 'denied';
  }
  if (apiLevel >= 33) return grants.readMediaImages ? 'full' : 'denied';
  return grants.readExternalStorage ? 'full' : 'denied';
}

const screenshotName = /^(screenshot|screen[ _-]?shot|screencapture|스크린샷)(?:[ _\-(]|\d|$)/i;
const screenshotDirectory = new Set(['screenshots', 'screenshot', 'screen_shot', 'screen-shot', 'screen shot', '스크린샷']);

export function isLikelyScreenshot(input: {displayName?: string; relativePath?: string}) {
  const baseName = (input.displayName || '').replace(/\.[^.]+$/, '').trim();
  if (screenshotName.test(baseName)) return true;
  return (input.relativePath || '')
    .replace(/\\/g, '/')
    .toLocaleLowerCase('en-US')
    .split('/')
    .map(segment => segment.trim())
    .some(segment => screenshotDirectory.has(segment));
}

export function isCreatedAfterEnablement(input: {dateAdded: number; dateTaken?: number}, enabledAt?: number) {
  if (!enabledAt) return true;
  if (input.dateTaken && input.dateTaken > 0) return input.dateTaken >= enabledAt;
  // MediaStore DATE_ADDED has one-second precision.
  return input.dateAdded + 999 >= enabledAt;
}
