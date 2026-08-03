jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

import {useAppStore} from '@/stores/useAppStore';
import {defaultAppSettings} from '@/utils/settingsMigration';
import {REFIND_PERSIST_SCHEMA_VERSION} from '@/services/collections/collectionMigration';
import {SMART_COLLECTION_CONFIG} from '@/services/collections/config';
import type {ScreenshotItem, SuggestedCollection} from '@/types';

const now = '2026-08-04T00:00:00.000Z';
const screenshot = (id: string, patch: Partial<ScreenshotItem> = {}): ScreenshotItem => ({
  id,
  imageUri: `file:///${id}.png`,
  title: id,
  extractedText: '',
  tags: [],
  source: 'unknown',
  status: 'inbox',
  isFavorite: false,
  createdAt: now,
  updatedAt: now,
  ...patch,
});

const suggestion = (patch: Partial<SuggestedCollection> = {}): SuggestedCollection => ({
  id: 'suggestion-japan',
  proposedName: 'Japan trip',
  normalizedName: 'japan travel',
  screenshotIds: ['one', 'two', 'three'],
  evidenceCount: 3,
  confidence: 0.84,
  keywords: ['japan', 'tokyo'],
  reasons: ['3 screenshots repeatedly mention Japan and Tokyo.'],
  status: 'pending',
  createdAt: now,
  updatedAt: now,
  algorithmVersion: SMART_COLLECTION_CONFIG.algorithmVersion,
  ...patch,
});

beforeEach(() => {
  useAppStore.setState({
    schemaVersion: REFIND_PERSIST_SCHEMA_VERSION,
    screenshots: [screenshot('one'), screenshot('two'), screenshot('three')],
    collections: [],
    suggestedCollections: [],
    collectionFeedback: [],
    organizationEvents: [],
    reminders: [],
    settings: {...defaultAppSettings},
    hydrated: false,
    collectionSuggestionsDirty: false,
    collectionSuggestionGenerating: false,
    collectionSuggestionError: undefined,
  });
});

describe('collection store actions', () => {
  test('creates, renames, archives, restores, and pins a collection', () => {
    const created = useAppStore.getState().createCollection('Japan trip').collection!;
    expect(created.normalizedName).toBeTruthy();
    expect(useAppStore.getState().renameCollection(created.id, 'Japan plans')).toBe(true);
    useAppStore.getState().pinCollection(created.id, true);
    useAppStore.getState().archiveCollection(created.id);
    expect(useAppStore.getState().collections[0]).toEqual(expect.objectContaining({name: 'Japan plans', isPinned: true, isArchived: true}));
    useAppStore.getState().restoreCollection(created.id);
    expect(useAppStore.getState().collections[0].isArchived).toBe(false);
  });

  test('warns about duplicate and near-duplicate names without silently merging', () => {
    const first = useAppStore.getState().createCollection('Travel').collection!;
    expect(useAppStore.getState().createCollection('Travel ideas')).toEqual(expect.objectContaining({error: 'similar', similarCollection: first}));
    expect(useAppStore.getState().createCollection('Travel ideas', {allowSimilar: true}).collection?.name).toBe('Travel ideas');
  });

  test('rejects collection names that have no searchable letters or numbers', () => {
    const created = useAppStore.getState().createCollection('---');
    const valid = useAppStore.getState().createCollection('Study').collection!;

    expect(created).toEqual({error: 'empty'});
    expect(useAppStore.getState().renameCollection(valid.id, '___')).toBe(false);
    expect(useAppStore.getState().collections[0].name).toBe('Study');
  });

  test('assigns, bulk assigns, and removes screenshot relationships', () => {
    const collection = useAppStore.getState().createCollection('Study').collection!;
    expect(useAppStore.getState().assignScreenshotToCollection('one', collection.id, {organize: true})).toBe(true);
    expect(useAppStore.getState().screenshots[0]).toEqual(expect.objectContaining({collectionId: collection.id, status: 'organized'}));
    expect(useAppStore.getState().assignScreenshotsToCollection(['two', 'three'], collection.id)).toBe(true);
    useAppStore.getState().removeScreenshotFromCollection('two');
    expect(useAppStore.getState().screenshots.find(item => item.id === 'two')?.collectionId).toBeUndefined();
    expect(useAppStore.getState().organizationEvents.some(event => event.type === 'bulk_assigned')).toBe(true);
  });

  test('deleting a collection removes assignments without deleting screenshots or metadata', () => {
    const collection = useAppStore.getState().createCollection('Receipts').collection!;
    useAppStore.getState().assignScreenshotToCollection('one', collection.id);
    useAppStore.getState().updateScreenshot('one', {tags: ['tax'], reminderAt: now, isFavorite: true, userNote: 'Keep'});
    useAppStore.getState().deleteCollection(collection.id);
    const retained = useAppStore.getState().screenshots.find(item => item.id === 'one')!;
    expect(useAppStore.getState().screenshots).toHaveLength(3);
    expect(retained).toEqual(expect.objectContaining({tags: ['tax'], reminderAt: now, isFavorite: true, userNote: 'Keep'}));
    expect(retained.collectionId).toBeUndefined();
  });

  test('accepting and renaming a suggestion creates a learned collection and records feedback', () => {
    useAppStore.setState({suggestedCollections: [suggestion()]});
    const collection = useAppStore.getState().renameAndAcceptCollectionSuggestion('suggestion-japan', '일본 여행')!;
    expect(collection).toEqual(expect.objectContaining({name: '일본 여행', source: 'learned'}));
    expect(useAppStore.getState().screenshots.every(item => item.collectionId === collection.id && item.status === 'organized')).toBe(true);
    expect(useAppStore.getState().collectionFeedback[0]).toEqual(expect.objectContaining({decision: 'renamed', finalCollectionName: '일본 여행'}));
  });

  test('preserves Needs Action workflow when accepting a group suggestion', () => {
    useAppStore.setState(state => ({
      screenshots: state.screenshots.map(item => item.id === 'one' ? {...item, suggestedAction: 'Book hotel'} : item),
      suggestedCollections: [suggestion()],
    }));

    useAppStore.getState().acceptCollectionSuggestion('suggestion-japan');

    expect(useAppStore.getState().screenshots.find(item => item.id === 'one')?.status).toBe('needs-action');
    expect(useAppStore.getState().screenshots.find(item => item.id === 'two')?.status).toBe('organized');
  });

  test('accepting one proposal invalidates overlapping pending proposal evidence', () => {
    useAppStore.setState({suggestedCollections: [
      suggestion(),
      suggestion({id: 'suggestion-overlap', proposedName: 'Travel ideas', screenshotIds: ['one', 'two', 'three']}),
    ]});

    useAppStore.getState().acceptCollectionSuggestion('suggestion-japan');

    expect(useAppStore.getState().suggestedCollections.find(item => item.id === 'suggestion-overlap')).toEqual(expect.objectContaining({
      status: 'expired',
      screenshotIds: [],
      evidenceCount: 0,
    }));
  });

  test('a manual correction detaches the screenshot from a pending proposal and is learned', () => {
    const selected = useAppStore.getState().createCollection('Study').collection!;
    useAppStore.setState({suggestedCollections: [suggestion()]});

    useAppStore.getState().assignScreenshotToCollection('one', selected.id);

    const state = useAppStore.getState();
    expect(state.suggestedCollections[0]).toEqual(expect.objectContaining({screenshotIds: ['two', 'three'], evidenceCount: 2, status: 'expired'}));
    expect(state.collectionFeedback.some(item => item.decision === 'changed' && item.suggestionId === 'suggestion-japan' && item.selectedCollectionId === selected.id)).toBe(true);
    expect(state.acceptCollectionSuggestion('suggestion-japan')).toBeUndefined();
    expect(useAppStore.getState().screenshots.find(item => item.id === 'one')?.collectionId).toBe(selected.id);
  });

  test('manual creation with selected screenshots also invalidates stale proposal membership', () => {
    useAppStore.setState({suggestedCollections: [suggestion()]});

    const created = useAppStore.getState().createCollection('My plan', {screenshotIds: ['one']}).collection!;

    expect(useAppStore.getState().screenshots.find(item => item.id === 'one')?.collectionId).toBe(created.id);
    expect(useAppStore.getState().suggestedCollections[0].screenshotIds).toEqual(['two', 'three']);
    expect(useAppStore.getState().collectionFeedback[0]).toEqual(expect.objectContaining({decision: 'changed', selectedCollectionId: created.id}));
  });

  test('dismisses proposals and resets learning without deleting collections or screenshots', () => {
    const collection = useAppStore.getState().createCollection('Keep me').collection!;
    useAppStore.setState({suggestedCollections: [suggestion()]});
    useAppStore.getState().dismissCollectionSuggestion('suggestion-japan');
    expect(useAppStore.getState().suggestedCollections[0].status).toBe('dismissed');
    expect(useAppStore.getState().collectionFeedback[0].decision).toBe('dismissed');
    useAppStore.getState().resetCollectionLearning();
    expect(useAppStore.getState().collections).toEqual([collection]);
    expect(useAppStore.getState().screenshots).toHaveLength(3);
    expect(useAppStore.getState().collectionFeedback).toEqual([]);
  });
});
