export type ScreenshotStatus = 'inbox' | 'needs-action' | 'organized' | 'archived';
export type ScreenshotSource = 'instagram'|'tiktok'|'youtube'|'browser'|'messages'|'maps'|'shopping'|'unknown'|'other';
export type ScreenshotImportOrigin = 'photo-library' | 'android-share' | 'automatic' | 'demo';

export type CollectionSource = 'user' | 'suggested' | 'learned' | 'migrated';

export type Collection = {
  id: string;
  name: string;
  normalizedName: string;
  source: CollectionSource;
  description?: string;
  icon?: string;
  colorToken?: string;
  createdAt: string;
  updatedAt: string;
  acceptedAt?: string;
  archivedAt?: string;
  evidenceCount?: number;
  confidence?: number;
  keywords?: string[];
  entityTypes?: string[];
  aliases?: string[];
  isPinned?: boolean;
  isArchived?: boolean;
};

export type SuggestedCollectionStatus = 'pending' | 'accepted' | 'renamed' | 'dismissed' | 'snoozed' | 'expired';

export type SuggestedCollection = {
  id: string;
  proposedName: string;
  normalizedName: string;
  description?: string;
  screenshotIds: string[];
  evidenceCount: number;
  confidence: number;
  keywords: string[];
  reasons: string[];
  status: SuggestedCollectionStatus;
  createdAt: string;
  updatedAt: string;
  acceptedCollectionId?: string;
  dismissedAt?: string;
  snoozedUntil?: string;
  algorithmVersion: string;
};

export type CollectionFeedbackDecision = 'accepted' | 'renamed' | 'changed' | 'dismissed' | 'removed';

export type CollectionFeedback = {
  id: string;
  screenshotIds: string[];
  suggestionId?: string;
  proposedName?: string;
  selectedCollectionId?: string;
  finalCollectionName?: string;
  decision: CollectionFeedbackDecision;
  createdAt: string;
  evidenceKeywords?: string[];
  algorithmVersion: string;
};

export type OrganizationEventType =
  | 'collection_created'
  | 'screenshot_assigned'
  | 'screenshot_removed'
  | 'suggestion_accepted'
  | 'suggestion_renamed'
  | 'suggestion_dismissed'
  | 'bulk_assigned';

export type OrganizationEvent = {
  id: string;
  type: OrganizationEventType;
  screenshotIds: string[];
  collectionId?: string;
  createdAt: string;
};

export interface ScreenshotItem {
  id:string;
  imageUri:string;
  thumbnailUri?:string;
  title:string;
  extractedText:string;
  summary?:string;
  collectionId?:string;
  suggestedCollectionId?:string;
  suggestedCollectionName?:string;
  collectionSuggestionReason?:string;
  /** @deprecated Used only to migrate ReFind v2 category assignments. */
  categoryId?:string;
  tags:string[];
  source:ScreenshotSource;
  sourceUrl?:string;
  sourceAccount?:string;
  savedReason?:string;
  userNote?:string;
  sharedText?:string;
  suggestedAction?:string;
  actionCompletedAt?:string;
  detectedDate?:string;
  detectedPlace?:string;
  detectedProduct?:string;
  detectedEvent?:string;
  detectedPrice?:string;
  reminderAt?:string;
  status:ScreenshotStatus;
  isFavorite:boolean;
  createdAt:string;
  updatedAt:string;
  confidence?:number;
  primaryCategory?:string;
  secondaryCategory?:string;
  itemType?:string;
  classificationConfidence?:number;
  attributes?: {
    brand?: string;
    color?: string;
    material?: string;
    style?: string;
    gender?: string;
    size?: string;
  };
  classificationSource?: 'ai' | 'ai-confirmed' | 'user-corrected';
  isReviewed?:boolean;
  importOrigin?:ScreenshotImportOrigin;
  fingerprint?:string;
  autoImportToken?:string;
  mediaStoreId?:string;
  fileName?:string;
}

export interface Reminder { id:string; screenshotId:string; at:string; completed:boolean; }

export interface ScreenshotAnalysisResult {
  suggestedTitle:string;
  extractedText:string;
  summary?:string;
  suggestedCollectionName?:string;
  suggestedTags:string[];
  suggestedSource:ScreenshotSource;
  suggestedAction?:string;
  detectedDate?:string;
  detectedPlace?:string;
  detectedProduct?:string;
  detectedEvent?:string;
  detectedPrice?:string;
  confidence:number;
  primaryCategory?:string;
  secondaryCategory?:string;
  itemType?:string;
  classificationConfidence?:number;
  attributes?: {
    brand?: string;
    color?: string;
    material?: string;
    style?: string;
    gender?: string;
    size?: string;
  };
}

export interface ScreenshotAnalysisContext { mimeType?:string; fileName?:string; }
export interface ScreenshotAnalyzer { analyze(imageUri:string, context?:ScreenshotAnalysisContext): Promise<ScreenshotAnalysisResult>; }

export type CollectionSuggestionSensitivity = 'conservative' | 'balanced' | 'more';

export type AppSettings = {
  appearance:'system'|'light'|'dark';
  libraryView:'grid'|'list';
  notificationsEnabled:boolean;
  onboardingDone:boolean;
  cloudAnalysisEnabled:boolean;
  automaticScreenshotImportEnabled:boolean;
  smartCollectionsEnabled:boolean;
  cloudCollectionSuggestionsEnabled:boolean;
  collectionSuggestionSensitivity:CollectionSuggestionSensitivity;
};
