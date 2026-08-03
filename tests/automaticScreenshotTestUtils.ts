import type {PendingScreenshot, ScreenshotMonitorState, ScreenshotNotificationAction} from '@/modules/refind-screenshot-monitor';
import type {AutomaticScreenshotMonitor} from '@/services/automaticScreenshots/nativeMonitor';
import type {ScreenshotImportResult} from '@/services/importScreenshots';
import type {ScreenshotItem} from '@/types';

export const enabledAt = 1_800_000_000_000;

export function makeCandidate(overrides: Partial<PendingScreenshot> = {}): PendingScreenshot {
  return {
    token: 'ms-101',
    mediaStoreId: '101',
    uri: 'file:///data/user/0/com.anonymous.refind/files/refind/auto-import/ms-101.png',
    originalUri: 'content://media/external/images/media/101',
    displayName: 'Screenshot_20260801.png',
    mimeType: 'image/png',
    relativePath: 'Pictures/Screenshots/',
    dateAdded: enabledAt + 1000,
    dateTaken: enabledAt + 1000,
    fileSize: 2048,
    fingerprint: 'md5:auto-101',
    ...overrides,
  };
}

export function makeItem(overrides: Partial<ScreenshotItem> = {}): ScreenshotItem {
  return {
    id: 'shot-101',
    imageUri: 'file:///data/user/0/com.anonymous.refind/files/refind/screenshots/101.png',
    title: 'Screenshot',
    extractedText: '',
    tags: ['saved'],
    source: 'unknown',
    status: 'inbox',
    isFavorite: false,
    createdAt: new Date(enabledAt + 1000).toISOString(),
    updatedAt: new Date(enabledAt + 1000).toISOString(),
    importOrigin: 'automatic',
    fingerprint: 'md5:auto-101',
    autoImportToken: 'ms-101',
    mediaStoreId: '101',
    ...overrides,
  };
}

export function makeImportResult(overrides: Partial<ScreenshotImportResult> = {}): ScreenshotImportResult {
  return {imported: [makeItem()], duplicates: [], failures: [], analysisFallbacks: [], ...overrides};
}

export class FakeAutomaticScreenshotMonitor implements AutomaticScreenshotMonitor {
  state: ScreenshotMonitorState = {supported: true, enabled: true, enabledAt, photoPermission: 'full', notificationPermission: 'granted'};
  candidates: PendingScreenshot[] = [];
  actions: ScreenshotNotificationAction[] = [];
  enabledCalls: boolean[] = [];
  acknowledged: Array<{token: string; screenshotId: string; imageUri: string}> = [];
  discarded: string[] = [];
  syncedFingerprints: string[][] = [];
  acknowledgeAccepted = true;

  async getState() { return this.state; }
  async requestPermissions() { return this.state; }
  async setEnabled(enabled: boolean) {
    this.enabledCalls.push(enabled);
    this.state = {...this.state, enabled};
    return this.state;
  }
  async reconcile() { return this.candidates; }
  async getPendingImports() { return this.candidates; }
  async acknowledgeImport(token: string, screenshotId: string, imageUri: string) {
    this.acknowledged.push({token, screenshotId, imageUri});
    return this.acknowledgeAccepted;
  }
  async discardImport(token: string) { this.discarded.push(token); }
  async consumeNotificationActions() { const result = this.actions; this.actions = []; return result; }
  async syncFingerprints(fingerprints: string[]) { this.syncedFingerprints.push(fingerprints); }
  async clearHistory() { this.candidates = []; this.actions = []; }
  addChangeListener() { return {remove() {}}; }
}
