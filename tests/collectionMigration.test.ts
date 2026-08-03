import {
  LEGACY_CATEGORY_BACKUP_KEY,
  REFIND_PERSIST_SCHEMA_VERSION,
  backupLegacyPersistedState,
  clearLegacyPersistedStateBackup,
  migrateLegacyCategoriesToCollections,
  normalizeCollectionNameForMigration,
} from '@/services/collections/collectionMigration';

const migratedAt = '2026-08-04T00:00:00.000Z';

const legacyState = () => ({
  screenshots: [
    {
      id: 'tokyo',
      imageUri: 'file:///tokyo.jpg',
      title: 'Tokyo hotel',
      extractedText: 'Shibuya booking',
      categoryId: 'travel',
      tags: ['japan', 'hotel'],
      source: 'browser',
      status: 'organized',
      isFavorite: true,
      userNote: 'Check cancellation date',
      createdAt: '2026-07-01T00:00:00.000Z',
      updatedAt: '2026-07-02T00:00:00.000Z',
    },
  ],
  categories: [
    {id: 'travel', name: 'Travel', icon: '✈', color: '#4973B8', isDefault: true},
    {id: 'food', name: 'Food', icon: '◉', color: '#C85E43', isDefault: true},
  ],
  reminders: [
    {id: 'r1', screenshotId: 'tokyo', at: '2026-08-10T00:00:00.000Z', completed: false},
  ],
  settings: {appearance: 'dark', onboardingDone: true},
});

describe('legacy category to collection migration', () => {
  test('creates a migrated collection only for a used legacy category', () => {
    const migrated = migrateLegacyCategoriesToCollections(legacyState(), {now: migratedAt});

    expect(migrated.schemaVersion).toBe(REFIND_PERSIST_SCHEMA_VERSION);
    expect(migrated).not.toHaveProperty('categories');
    expect(migrated.collections).toEqual([
      {
        id: 'travel',
        name: 'Travel',
        normalizedName: 'travel',
        source: 'migrated',
        icon: '✈',
        colorToken: '#4973B8',
        createdAt: migratedAt,
        updatedAt: migratedAt,
      },
    ]);
    expect(migrated.collections).not.toEqual(
      expect.arrayContaining([expect.objectContaining({name: 'Food'})]),
    );
  });

  test('does not turn empty defaults into collections for a new user', () => {
    const state = legacyState();
    state.screenshots = [];

    const migrated = migrateLegacyCategoriesToCollections(state, {now: migratedAt});

    expect(migrated.collections).toEqual([]);
    expect(migrated.screenshots).toEqual([]);
    expect(migrated).not.toHaveProperty('categories');
  });

  test('moves the relationship while preserving screenshot metadata and related state', () => {
    const before = legacyState();
    const originalScreenshot = before.screenshots[0];
    const migrated = migrateLegacyCategoriesToCollections(before, {now: migratedAt});
    const screenshot = migrated.screenshots[0];

    expect(screenshot).toEqual({
      ...originalScreenshot,
      categoryId: undefined,
      collectionId: 'travel',
    });
    expect(screenshot).not.toHaveProperty('categoryId');
    expect(migrated.reminders).toEqual(before.reminders);
    expect(migrated.settings).toEqual(before.settings);
  });

  test('is idempotent, including timestamps and collection IDs', () => {
    const once = migrateLegacyCategoriesToCollections(legacyState(), {now: migratedAt});
    const twice = migrateLegacyCategoriesToCollections(once, {
      now: '2030-01-01T00:00:00.000Z',
    });

    expect(twice).toEqual(once);
  });

  test('deduplicates legacy names and maps both relationships to one stable collection', () => {
    const state = legacyState();
    state.categories = [
      {id: 'trip-a', name: 'Japan Trips', icon: '✈', color: '#111', isDefault: false},
      {id: 'trip-b', name: 'trip to japan', icon: '✈', color: '#222', isDefault: false},
    ];
    state.screenshots = [
      {...state.screenshots[0], id: 'one', categoryId: 'trip-a'},
      {...state.screenshots[0], id: 'two', categoryId: 'trip-b'},
    ];

    const migrated = migrateLegacyCategoriesToCollections(state, {now: migratedAt});

    expect(migrated.collections).toHaveLength(1);
    expect(migrated.collections[0]).toEqual(expect.objectContaining({id: 'trip-a'}));
    expect(migrated.screenshots).toEqual([
      expect.objectContaining({id: 'one', collectionId: 'trip-a'}),
      expect.objectContaining({id: 'two', collectionId: 'trip-a'}),
    ]);
  });

  test('prefers an existing collection with the same normalized name', () => {
    const state = {
      ...legacyState(),
      collections: [
        {
          id: 'user-japan',
          name: 'Japan trip',
          normalizedName: 'japan trip',
          source: 'user',
          createdAt: '2026-06-01T00:00:00.000Z',
          updatedAt: '2026-06-01T00:00:00.000Z',
        },
      ],
      categories: [{id: 'legacy-japan', name: 'Trip to Japan', isDefault: false}],
      screenshots: [{...legacyState().screenshots[0], categoryId: 'legacy-japan'}],
    };

    const migrated = migrateLegacyCategoriesToCollections(state, {now: migratedAt});

    expect(migrated.collections).toEqual([
      {...state.collections[0], normalizedName: 'japan travel'},
    ]);
    expect(migrated.screenshots[0]).toEqual(
      expect.objectContaining({collectionId: 'user-japan'}),
    );
  });

  test('uses a deterministic ID if a legacy ID collides with a different collection', () => {
    const state = {
      ...legacyState(),
      collections: [{id: 'travel', name: 'Work', normalizedName: 'work', source: 'user'}],
    };

    const migrated = migrateLegacyCategoriesToCollections(state, {now: migratedAt});

    expect(migrated.collections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({id: 'migrated-travel', name: 'Travel'}),
      ]),
    );
    expect(migrated.screenshots[0]).toEqual(
      expect.objectContaining({collectionId: 'migrated-travel'}),
    );
  });

  test('repairs a partially migrated dangling collection relationship', () => {
    const state = legacyState();
    state.screenshots = [
      {
        ...(state.screenshots[0] as Record<string, unknown>),
        collectionId: 'missing-collection',
      } as unknown as (typeof state.screenshots)[number],
    ];

    const migrated = migrateLegacyCategoriesToCollections(state, {now: migratedAt});

    expect(migrated.collections).toEqual([
      expect.objectContaining({id: 'travel', source: 'migrated'}),
    ]);
    expect(migrated.screenshots[0]).toEqual(
      expect.objectContaining({collectionId: 'travel'}),
    );
    expect(migrated.screenshots[0]).not.toHaveProperty('categoryId');
  });

  test('preserves a future schema version instead of downgrading it', () => {
    const migrated = migrateLegacyCategoriesToCollections(
      {...legacyState(), schemaVersion: 9},
      {now: migratedAt},
    );
    expect(migrated.schemaVersion).toBe(9);
  });

  test('moves the legacy Completed state into action metadata and the Organized workflow', () => {
    const state = legacyState();
    state.screenshots = [{...state.screenshots[0], status: 'completed'}];

    const migrated = migrateLegacyCategoriesToCollections(state, {now: migratedAt});

    expect(migrated.screenshots[0]).toEqual(expect.objectContaining({
      status: 'organized',
      actionCompletedAt: state.screenshots[0].updatedAt,
      collectionId: 'travel',
    }));
    expect(migrateLegacyCategoriesToCollections(migrated, {now: '2030-01-01T00:00:00.000Z'})).toEqual(migrated);
  });
});

describe('collection-name normalization during migration', () => {
  test.each([
    ['Japan Trip', 'trip to japan'],
    ['Japan Trips', 'japan-trip'],
    ['  React   Native  ', 'react_native'],
    ['서울 맛집', '서울-맛집'],
  ])('treats %s and %s as the same exact normalized name', (left, right) => {
    expect(normalizeCollectionNameForMigration(left)).toBe(
      normalizeCollectionNameForMigration(right),
    );
  });
});

describe('legacy-state backup', () => {
  test('writes a legacy payload once under a separate AsyncStorage key', async () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: jest.fn(async (key: string) => values.get(key) ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        values.set(key, value);
      }),
    };

    await expect(
      backupLegacyPersistedState(storage, legacyState(), {now: migratedAt}),
    ).resolves.toBe(true);
    await expect(
      backupLegacyPersistedState(storage, legacyState(), {now: migratedAt}),
    ).resolves.toBe(false);

    expect(storage.setItem).toHaveBeenCalledTimes(1);
    const backup = JSON.parse(values.get(LEGACY_CATEGORY_BACKUP_KEY) ?? '{}');
    expect(backup).toEqual(
      expect.objectContaining({
        schemaVersion: 0,
        backedUpAt: migratedAt,
        state: expect.objectContaining({categories: expect.any(Array)}),
      }),
    );
  });

  test('backup failure never blocks migration/hydration', async () => {
    const storage = {
      getItem: jest.fn(async () => null),
      setItem: jest.fn(async () => {
        throw new Error('disk full');
      }),
    };

    await expect(backupLegacyPersistedState(storage, legacyState())).resolves.toBe(false);
  });

  test('the in-app delete-all path can remove the separate migration backup', async () => {
    const storage = {removeItem: jest.fn(async () => undefined)};

    await expect(clearLegacyPersistedStateBackup(storage)).resolves.toBe(true);

    expect(storage.removeItem).toHaveBeenCalledWith(LEGACY_CATEGORY_BACKUP_KEY);
  });
});
