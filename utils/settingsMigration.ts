import {AppSettings} from '@/types';

export const defaultAppSettings: AppSettings = {
  appearance: 'system',
  libraryView: 'grid',
  notificationsEnabled: true,
  onboardingDone: false,
  automaticScreenshotImportEnabled: false,
};

export function mergeAppSettings(saved?: Partial<AppSettings>): AppSettings {
  return {
    appearance: saved?.appearance === 'light' || saved?.appearance === 'dark' || saved?.appearance === 'system'
      ? saved.appearance
      : defaultAppSettings.appearance,
    libraryView: saved?.libraryView === 'list' || saved?.libraryView === 'grid'
      ? saved.libraryView
      : defaultAppSettings.libraryView,
    notificationsEnabled: typeof saved?.notificationsEnabled === 'boolean'
      ? saved.notificationsEnabled
      : defaultAppSettings.notificationsEnabled,
    onboardingDone: typeof saved?.onboardingDone === 'boolean'
      ? saved.onboardingDone
      : defaultAppSettings.onboardingDone,
    automaticScreenshotImportEnabled: typeof saved?.automaticScreenshotImportEnabled === 'boolean'
      ? saved.automaticScreenshotImportEnabled
      : defaultAppSettings.automaticScreenshotImportEnabled,
  };
}
