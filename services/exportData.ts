import type {AppSettings, Collection, CollectionFeedback, OrganizationEvent, Reminder, ScreenshotItem, SuggestedCollection} from '@/types';
import {REFIND_PERSIST_SCHEMA_VERSION} from '@/services/collections/collectionMigration';
import {SMART_COLLECTION_CONFIG} from '@/services/collections/config';

export type ReFindMetadataExportInput = {
  screenshots: ScreenshotItem[];
  collections: Collection[];
  suggestedCollections: SuggestedCollection[];
  collectionFeedback: CollectionFeedback[];
  organizationEvents: OrganizationEvent[];
  reminders: Reminder[];
  settings: AppSettings;
};

export function buildReFindMetadataExport(input: ReFindMetadataExportInput, exportedAt = new Date().toISOString()) {
  return {
    version: 2,
    schemaVersion: REFIND_PERSIST_SCHEMA_VERSION,
    algorithmVersion: SMART_COLLECTION_CONFIG.algorithmVersion,
    exportedAt,
    ...input,
  };
}
