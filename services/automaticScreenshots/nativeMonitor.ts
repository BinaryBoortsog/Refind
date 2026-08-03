import {Platform} from 'react-native';
import RefindScreenshotMonitor from '@/modules/refind-screenshot-monitor';
import type {
  PendingScreenshot,
  ScreenshotMonitorChangeEvent,
  ScreenshotMonitorState,
  ScreenshotNotificationAction,
} from '@/modules/refind-screenshot-monitor';

export interface AutomaticScreenshotMonitor {
  getState(): Promise<ScreenshotMonitorState>;
  requestPermissions(): Promise<ScreenshotMonitorState>;
  setEnabled(enabled: boolean): Promise<ScreenshotMonitorState>;
  reconcile(): Promise<PendingScreenshot[]>;
  getPendingImports(): Promise<PendingScreenshot[]>;
  acknowledgeImport(token: string, screenshotId: string, imageUri: string): Promise<boolean>;
  discardImport(token: string): Promise<void>;
  consumeNotificationActions(): Promise<ScreenshotNotificationAction[]>;
  syncFingerprints(fingerprints: string[]): Promise<void>;
  clearHistory(): Promise<void>;
  addChangeListener(listener: (event: ScreenshotMonitorChangeEvent) => void): {remove(): void};
}

const unavailableState: ScreenshotMonitorState = {
  supported: false,
  enabled: false,
  photoPermission: 'unavailable',
  notificationPermission: 'denied',
};

const unavailableMonitor: AutomaticScreenshotMonitor = {
  async getState() { return unavailableState; },
  async requestPermissions() { return unavailableState; },
  async setEnabled() { return unavailableState; },
  async reconcile() { return []; },
  async getPendingImports() { return []; },
  async acknowledgeImport() { return false; },
  async discardImport() {},
  async consumeNotificationActions() { return []; },
  async syncFingerprints() {},
  async clearHistory() {},
  addChangeListener() { return {remove() {}}; },
};

const nativeModule = Platform.OS === 'android' ? RefindScreenshotMonitor : null;

export const automaticScreenshotMonitor: AutomaticScreenshotMonitor = nativeModule ? {
  getState: () => nativeModule.getState(),
  requestPermissions: () => nativeModule.requestPermissions(),
  setEnabled: enabled => nativeModule.setEnabled(enabled),
  reconcile: () => nativeModule.reconcile(),
  getPendingImports: () => nativeModule.getPendingImports(),
  acknowledgeImport: (token, screenshotId, imageUri) => nativeModule.acknowledgeImport(token, screenshotId, imageUri),
  discardImport: token => nativeModule.discardImport(token),
  consumeNotificationActions: () => nativeModule.consumeNotificationActions(),
  syncFingerprints: fingerprints => nativeModule.syncFingerprints(fingerprints),
  clearHistory: () => nativeModule.clearHistory(),
  addChangeListener: listener => nativeModule.addListener('onChange', listener),
} : unavailableMonitor;
