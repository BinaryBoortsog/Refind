import {NativeModule, registerWebModule} from 'expo';

import {
  PendingScreenshot,
  RefindScreenshotMonitorModuleEvents,
  ScreenshotMonitorState,
  ScreenshotNotificationAction,
} from './RefindScreenshotMonitor.types';

// RefindScreenshotMonitorModule is not available on the web platform.
class RefindScreenshotMonitorModule extends NativeModule<RefindScreenshotMonitorModuleEvents> {
  async getState(): Promise<ScreenshotMonitorState> { return {supported: false, enabled: false, photoPermission: 'unavailable', notificationPermission: 'denied'}; }
  async requestPermissions() { return this.getState(); }
  async setEnabled() { return this.getState(); }
  async reconcile(): Promise<PendingScreenshot[]> { return []; }
  async getPendingImports(): Promise<PendingScreenshot[]> { return []; }
  async acknowledgeImport() { return false; }
  async discardImport() {}
  async consumeNotificationActions(): Promise<ScreenshotNotificationAction[]> { return []; }
  async syncFingerprints() {}
  async clearHistory() {}
  async recognizeText() { return ''; }
  async copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
}

export default registerWebModule(RefindScreenshotMonitorModule, 'RefindScreenshotMonitorModule');
