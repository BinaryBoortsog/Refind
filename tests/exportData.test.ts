import {buildReFindMetadataExport} from '@/services/exportData';
import {fixtureCollections, fixtures} from './fixtures';
import {defaultAppSettings} from '@/utils/settingsMigration';

test('metadata export includes screenshots, folders, reminders, and settings without secrets', () => {
  const exported = buildReFindMetadataExport({
    screenshots: fixtures,
    collections: fixtureCollections,
    reminders: [],
    settings: defaultAppSettings,
  }, '2026-08-04T00:00:00.000Z');

  expect(exported).toEqual(expect.objectContaining({
    version: 3,
    screenshots: expect.arrayContaining([expect.objectContaining({collectionId: 'japan-trip'})]),
    collections: fixtureCollections,
  }));
  expect(JSON.stringify(exported)).not.toMatch(/OPENROUTER_API_KEY|OPENAI_API_KEY|sk-or-/i);
});
