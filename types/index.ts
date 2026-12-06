export type ScreenshotStatus = 'inbox' | 'needs-action' | 'organized' | 'archived';
export type ScreenshotSource = 'instagram' | 'tiktok' | 'youtube' | 'browser' | 'messages' | 'maps' | 'shopping' | 'unknown' | 'other';
export type ScreenshotImportOrigin = 'photo-library' | 'android-share' | 'automatic' | 'demo';

export type Collection = {
  id: string;
  name: string;
  normalizedName: string;
  description?: string;
  icon?: string;
  colorToken?: string;
  isPrebuilt?: boolean;
  isPinned?: boolean;
  isArchived?: boolean;
  archivedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export interface ScreenshotItem {
  id: string;
  imageUri: string;
  thumbnailUri?: string;
  title: string;
  extractedText: string;
  summary?: string;
  collectionId?: string;
  tags: string[];
  source: ScreenshotSource;
  sourceUrl?: string;
  userNote?: string;
  sharedText?: string;
  suggestedAction?: string;
  actionCompletedAt?: string;
  detectedDate?: string;
  detectedPlace?: string;
  detectedPrice?: string;
  reminderAt?: string;
  status: ScreenshotStatus;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
  confidence?: number;
  isReviewed?: boolean;
  importOrigin?: ScreenshotImportOrigin;
  fingerprint?: string;
  autoImportToken?: string;
  mediaStoreId?: string;
  fileName?: string;
}

export interface Reminder {
  id: string;
  screenshotId: string;
  at: string;
  completed: boolean;
}

export interface ScreenshotAnalysisResult {
  suggestedTitle: string;
  extractedText: string;
  summary?: string;
  suggestedFolderId?: string;
  suggestedCollectionName?: string;
  suggestedTags: string[];
  suggestedSource: ScreenshotSource;
  suggestedAction?: string;
  detectedDate?: string;
  detectedPlace?: string;
  detectedPrice?: string;
  confidence: number;
}

export interface ScreenshotAnalysisContext {
  mimeType?: string;
  fileName?: string;
}

export interface ScreenshotAnalyzer {
  analyze(imageUri: string, context?: ScreenshotAnalysisContext): Promise<ScreenshotAnalysisResult>;
}

export type AppSettings = {
  appearance: 'system' | 'light' | 'dark';
  libraryView: 'grid' | 'list';
  notificationsEnabled: boolean;
  onboardingDone: boolean;
  automaticScreenshotImportEnabled: boolean;
};
