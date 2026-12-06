import {NativeModule, requireOptionalNativeModule} from 'expo';

import {
  PendingScreenshot,
  RefindScreenshotMonitorModuleEvents,
  ScreenshotMonitorState,
  ScreenshotNotificationAction,
} from './RefindScreenshotMonitor.types';

declare class RefindScreenshotMonitorModule extends NativeModule<RefindScreenshotMonitorModuleEvents> {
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
  recognizeText(uri: string): Promise<string>;
  copyText(text: string): Promise<boolean>;
}

export default requireOptionalNativeModule<RefindScreenshotMonitorModule>('RefindScreenshotMonitor');
