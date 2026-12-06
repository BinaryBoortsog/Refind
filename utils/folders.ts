import {PREBUILT_FOLDERS} from '@/constants/prebuiltFolders';
import type {Collection} from '@/types';

export function normalizeCollectionName(value: string): string {
  return value
    .normalize('NFKC')
    .trim()
    .toLocaleLowerCase('en-US')
    .replace(/[_-]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function areCollectionNamesSimilar(first: string, second: string): boolean {
  const a = normalizeCollectionName(first);
  const b = normalizeCollectionName(second);
  if (!a || !b) return false;
  if (a === b) return true;
  return (a.length >= 4 && b.includes(a)) || (b.length >= 4 && a.includes(b));
}

export function isCollectionArchived(collection: Pick<Collection, 'isArchived' | 'archivedAt'>): boolean {
  return Boolean(collection.isArchived || collection.archivedAt);
}

export function ensurePrebuiltFolders(existing: readonly Collection[]): Collection[] {
  const seenNormalized = new Set(existing.map(item => normalizeCollectionName(item.name)));
  const seenIds = new Set(existing.map(item => item.id));
  const missing = PREBUILT_FOLDERS.filter(
    folder => !seenIds.has(folder.id) && !seenNormalized.has(folder.normalizedName),
  );
  return missing.length ? [...existing, ...missing] : [...existing];
}
