import {buildReFindMetadataExport} from '@/services/exportData';
import {fixtureCollections, fixtures} from './fixtures';
import {defaultAppSettings} from '@/utils/settingsMigration';
import {SMART_COLLECTION_CONFIG} from '@/services/collections/config';
import {REFIND_PERSIST_SCHEMA_VERSION} from '@/services/collections/collectionMigration';

test('metadata export includes Smart Collection relationships and learning data without secrets', () => {
  const exported = buildReFindMetadataExport({
    screenshots: fixtures,
    collections: fixtureCollections,
    suggestedCollections: [],
    collectionFeedback: [],
    organizationEvents: [],
    reminders: [],
    settings: defaultAppSettings,
  }, '2026-08-04T00:00:00.000Z');

  expect(exported).toEqual(expect.objectContaining({
    version: 2,
    schemaVersion: REFIND_PERSIST_SCHEMA_VERSION,
    algorithmVersion: SMART_COLLECTION_CONFIG.algorithmVersion,
    screenshots: expect.arrayContaining([expect.objectContaining({collectionId: 'japan-trip'})]),
    collections: fixtureCollections,
  }));
  expect(JSON.stringify(exported)).not.toMatch(/OPENROUTER_API_KEY|OPENAI_API_KEY|sk-or-/i);
});
