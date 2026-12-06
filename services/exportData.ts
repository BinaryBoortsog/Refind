import type {AppSettings, Collection, Reminder, ScreenshotItem} from '@/types';

export type ReFindMetadataExportInput = {
  screenshots: ScreenshotItem[];
  collections: Collection[];
  reminders: Reminder[];
  settings: AppSettings;
};

export function buildReFindMetadataExport(input: ReFindMetadataExportInput, exportedAt = new Date().toISOString()) {
  return {
    version: 3,
    exportedAt,
    ...input,
  };
}
