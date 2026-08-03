import {normalizeCollectionName} from '@/services/collections/collectionSimilarity';

/**
 * Zustand persist treats an omitted `version` option as version 0. Smart
 * Version 1 introduced Smart Collections. Version 2 normalizes the screenshot
 * workflow to the four supported states while preserving completed-action
 * meaning separately from workflow status.
 */
export const REFIND_PERSIST_SCHEMA_VERSION = 2;

export const LEGACY_CATEGORY_BACKUP_KEY =
  'refind-v2:legacy-category-backup:v0';

type UnknownRecord = Record<string, unknown>;

export type LegacyCategoryForMigration = {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  isDefault?: boolean;
};

/**
 * This intentionally mirrors the public Collection model without importing it.
 * Keeping the migration structural lets Zustand hydrate old data even while the
 * application types evolve in a later schema version.
 */
export type MigratedCollection = UnknownRecord & {
  id: string;
  name: string;
  normalizedName: string;
  source: 'migrated';
  icon?: string;
  colorToken?: string;
  createdAt: string;
  updatedAt: string;
};

export type MigratedPersistedState = UnknownRecord & {
  schemaVersion: number;
  screenshots: unknown[];
  collections: unknown[];
  suggestedCollections: unknown[];
  collectionFeedback: unknown[];
  organizationEvents: unknown[];
};

type MigrationOptions = {
  /** Injectable to make migration snapshots deterministic in tests. */
  now?: string;
};

type AsyncKeyValueStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

type AsyncRemovableStorage = {
  removeItem(key: string): Promise<void>;
};

const own = (value: UnknownRecord, key: string) =>
  Object.prototype.hasOwnProperty.call(value, key);

const record = (value: unknown): UnknownRecord | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as UnknownRecord)
    : undefined;

const nonEmptyString = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
};

/**
 * Conservative exact-name normalization for migration deduplication. Broader
 * semantic similarity (for example Travel versus Vacation) belongs in the
 * suggestion engine and must not silently merge user data during migration.
 */
export function normalizeCollectionNameForMigration(name: string): string {
  return normalizeCollectionName(name);
}

function humanizeLegacyId(id: string): string {
  const words = id
    .replace(/^custom[-_]?/iu, '')
    .replace(/[-_]+/gu, ' ')
    .trim();
  if (!words) return 'Imported collection';
  return `${words.charAt(0).toLocaleUpperCase()}${words.slice(1)}`;
}

function legacyCategory(value: unknown): LegacyCategoryForMigration | undefined {
  const item = record(value);
  if (!item) return undefined;
  const id = nonEmptyString(item.id);
  if (!id) return undefined;
  return {
    id,
    name: nonEmptyString(item.name) ?? humanizeLegacyId(id),
    ...(nonEmptyString(item.icon) ? {icon: nonEmptyString(item.icon)} : {}),
    ...(nonEmptyString(item.color) ? {color: nonEmptyString(item.color)} : {}),
    ...(typeof item.isDefault === 'boolean' ? {isDefault: item.isDefault} : {}),
  };
}

function deterministicCollectionId(
  preferredId: string,
  occupiedIds: Set<string>,
): string {
  if (!occupiedIds.has(preferredId)) return preferredId;
  const base = `migrated-${preferredId}`;
  if (!occupiedIds.has(base)) return base;
  let suffix = 2;
  while (occupiedIds.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

function migrationTimestamp(options?: MigrationOptions): string {
  return options?.now ?? new Date().toISOString();
}

/**
 * Convert legacy category relationships to primary collection relationships.
 *
 * Important properties:
 * - only categories referenced by screenshots are converted;
 * - all unrelated state and screenshot metadata is copied verbatim;
 * - duplicate normalized names resolve to one canonical collection;
 * - existing collection IDs win over legacy category IDs;
 * - running the migration repeatedly produces the same data;
 * - structural checks repair interrupted/partial migrations even if a version
 *   number was already written.
 */
export function migrateLegacyCategoriesToCollections(
  persistedState: unknown,
  options?: MigrationOptions,
): MigratedPersistedState {
  const source = record(persistedState) ?? {};
  const screenshots = Array.isArray(source.screenshots) ? source.screenshots : [];
  const categoryValues = Array.isArray(source.categories) ? source.categories : [];
  const categories = categoryValues
    .map(legacyCategory)
    .filter((item): item is LegacyCategoryForMigration => Boolean(item));
  const categoryById = new Map(categories.map(item => [item.id, item]));

  const existingCollections = Array.isArray(source.collections)
    ? [...source.collections]
    : [];
  const collections = existingCollections.map(value => {
    const item = record(value);
    const name = item && nonEmptyString(item.name);
    if (!item || !name) return value;
    const normalizedName = normalizeCollectionNameForMigration(name);
    if (item.normalizedName === normalizedName) return value;
    return {...item, normalizedName};
  });

  const collectionIdByNormalizedName = new Map<string, string>();
  const occupiedIds = new Set<string>();
  for (const value of collections) {
    const item = record(value);
    if (!item) continue;
    const id = nonEmptyString(item.id);
    const name = nonEmptyString(item.name);
    const normalizedName = name
      ? normalizeCollectionNameForMigration(name)
      : nonEmptyString(item.normalizedName);
    if (id) occupiedIds.add(id);
    if (id && normalizedName && !collectionIdByNormalizedName.has(normalizedName)) {
      collectionIdByNormalizedName.set(normalizedName, id);
    }
  }

  // A legacy category is "used" only when a screenshot still needs that
  // relationship migrated, or when a partial migration left a dangling
  // collectionId that the category can repair.
  const usedCategoryIds = new Set<string>();
  for (const value of screenshots) {
    const item = record(value);
    if (!item) continue;
    const categoryId = nonEmptyString(item.categoryId);
    if (!categoryId) continue;
    const collectionId = nonEmptyString(item.collectionId);
    if (!collectionId || !occupiedIds.has(collectionId)) usedCategoryIds.add(categoryId);
  }

  const orderedUsedIds = [
    ...categories.filter(item => usedCategoryIds.has(item.id)).map(item => item.id),
    ...[...usedCategoryIds].filter(id => !categoryById.has(id)),
  ];
  const categoryToCollectionId = new Map<string, string>();
  const now = migrationTimestamp(options);

  for (const categoryId of orderedUsedIds) {
    const category =
      categoryById.get(categoryId) ??
      ({id: categoryId, name: humanizeLegacyId(categoryId)} satisfies LegacyCategoryForMigration);
    const normalizedName = normalizeCollectionNameForMigration(category.name);
    const matchingCollectionId = collectionIdByNormalizedName.get(normalizedName);
    if (matchingCollectionId) {
      categoryToCollectionId.set(categoryId, matchingCollectionId);
      continue;
    }

    const id = deterministicCollectionId(category.id, occupiedIds);
    const migrated: MigratedCollection = {
      id,
      name: category.name,
      normalizedName,
      source: 'migrated',
      ...(category.icon ? {icon: category.icon} : {}),
      ...(category.color ? {colorToken: category.color} : {}),
      createdAt: now,
      updatedAt: now,
    };
    collections.push(migrated);
    occupiedIds.add(id);
    collectionIdByNormalizedName.set(normalizedName, id);
    categoryToCollectionId.set(categoryId, id);
  }

  const migratedScreenshots = screenshots.map(value => {
    const original = record(value);
    if (!original) return value;
    const item = original.status === 'completed'
      ? {
        ...original,
        status: 'organized',
        actionCompletedAt: nonEmptyString(original.actionCompletedAt)
          ?? nonEmptyString(original.updatedAt)
          ?? nonEmptyString(original.createdAt),
      }
      : original;
    if (!own(item, 'categoryId')) return item;
    const categoryId = nonEmptyString(item.categoryId);
    const currentCollectionId = nonEmptyString(item.collectionId);
    const {categoryId: _legacyCategoryId, ...withoutLegacyCategory} = item;

    if (currentCollectionId && occupiedIds.has(currentCollectionId)) {
      return withoutLegacyCategory;
    }
    const migratedCollectionId = categoryId
      ? categoryToCollectionId.get(categoryId)
      : undefined;
    return migratedCollectionId
      ? {...withoutLegacyCategory, collectionId: migratedCollectionId}
      : withoutLegacyCategory;
  });

  const {categories: _legacyCategories, ...withoutLegacyCategories} = source;
  const savedSchemaVersion =
    typeof source.schemaVersion === 'number' && Number.isFinite(source.schemaVersion)
      ? source.schemaVersion
      : 0;

  return {
    ...withoutLegacyCategories,
    schemaVersion: Math.max(savedSchemaVersion, REFIND_PERSIST_SCHEMA_VERSION),
    screenshots: migratedScreenshots,
    collections,
    suggestedCollections: Array.isArray(source.suggestedCollections)
      ? source.suggestedCollections
      : [],
    collectionFeedback: Array.isArray(source.collectionFeedback)
      ? source.collectionFeedback
      : [],
    organizationEvents: Array.isArray(source.organizationEvents)
      ? source.organizationEvents
      : [],
  };
}

/** True when a payload still contains data that should be backed up/migrated. */
export function hasLegacyCategoryData(persistedState: unknown): boolean {
  const source = record(persistedState);
  if (!source) return false;
  if (Array.isArray(source.categories) && source.categories.length > 0) return true;
  if (!Array.isArray(source.screenshots)) return false;
  return source.screenshots.some(value => {
    const item = record(value);
    return Boolean(item && own(item, 'categoryId'));
  });
}

/**
 * Best-effort, write-once backup for use from Zustand's async `migrate`
 * callback. Backup failure deliberately does not prevent hydration.
 */
export async function backupLegacyPersistedState(
  storage: AsyncKeyValueStorage,
  persistedState: unknown,
  options?: MigrationOptions & {key?: string},
): Promise<boolean> {
  if (!hasLegacyCategoryData(persistedState)) return false;
  const key = options?.key ?? LEGACY_CATEGORY_BACKUP_KEY;
  try {
    if (await storage.getItem(key)) return false;
    await storage.setItem(
      key,
      JSON.stringify({
        schemaVersion: 0,
        backedUpAt: migrationTimestamp(options),
        state: persistedState,
      }),
    );
    return true;
  } catch {
    return false;
  }
}

export async function clearLegacyPersistedStateBackup(
  storage: AsyncRemovableStorage,
  key = LEGACY_CATEGORY_BACKUP_KEY,
): Promise<boolean> {
  try {
    await storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
