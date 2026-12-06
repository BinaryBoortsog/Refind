export type ScreenshotPhotoPermission = 'full' | 'partial' | 'denied' | 'unavailable';
export type ScreenshotNotificationPermission = 'granted' | 'denied' | 'not-requested';

export type ScreenshotMonitorState = {
  supported: boolean;
  enabled: boolean;
  enabledAt?: number;
  photoPermission: ScreenshotPhotoPermission;
  notificationPermission: ScreenshotNotificationPermission;
};

export type PendingScreenshot = {
  token: string;
  mediaStoreId: string;
  uri: string;
  originalUri: string;
  displayName: string;
  mimeType: string;
  relativePath?: string;
  dateAdded: number;
  dateTaken?: number;
  fileSize?: number;
  fingerprint?: string;
};

export type ScreenshotNotificationAction = {
  type: 'organize' | 'choose-folder' | 'undo';
  token: string;
  screenshotId?: string;
};

export type ScreenshotMonitorChangeEvent = {reason: 'media' | 'undo' | 'organize' | 'choose-folder' | 'reconcile'};

export type RefindScreenshotMonitorModuleEvents = {
  onChange: (params: ScreenshotMonitorChangeEvent) => void;
};
