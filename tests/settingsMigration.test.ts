import {defaultAppSettings, mergeAppSettings} from '@/utils/settingsMigration';

describe('automatic screenshot setting migration', () => {
  test('existing installs receive the opt-in default without losing old settings', () => {
    const migrated = mergeAppSettings({onboardingDone: true, appearance: 'dark'});

    expect(migrated.onboardingDone).toBe(true);
    expect(migrated.appearance).toBe('dark');
    expect(migrated.automaticScreenshotImportEnabled).toBe(false);
  });

  test('unknown legacy settings fields are dropped cleanly', () => {
    expect(mergeAppSettings({notificationsEnabled: false, cloudAnalysisEnabled: true} as any)).toEqual({
      ...defaultAppSettings,
      notificationsEnabled: false,
    });
  });
});
