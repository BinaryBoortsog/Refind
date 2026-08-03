import {AppSettings} from '@/types';

export const defaultAppSettings: AppSettings = {
  appearance: 'system',
  libraryView: 'grid',
  notificationsEnabled: true,
  onboardingDone: false,
  cloudAnalysisEnabled: false,
  automaticScreenshotImportEnabled: false,
  smartCollectionsEnabled: true,
  cloudCollectionSuggestionsEnabled: false,
  collectionSuggestionSensitivity: 'conservative',
};

export function mergeAppSettings(saved?: Partial<AppSettings>): AppSettings {
  const merged = {...defaultAppSettings, ...saved};
  // Collection metadata may only leave the device under the existing cloud
  // analysis consent. Keep the persisted sub-setting, but never enable it
  // while the parent consent is off.
  if (!merged.cloudAnalysisEnabled) merged.cloudCollectionSuggestionsEnabled = false;
  return merged;
}
