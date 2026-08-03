jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

jest.mock('@/services/collections', () => ({
  generateSmartCollectionSuggestions: jest.fn(async () => [{
    id: 'local-japan',
    proposedName: 'Japan trip',
    normalizedName: 'japan travel',
    screenshotIds: ['s0', 's1', 's2'],
    evidenceCount: 3,
    confidence: 0.8,
    keywords: ['japan'],
    reasons: ['3 screenshots repeatedly mention Japan.'],
    status: 'pending',
    createdAt: '2026-08-04T00:00:00.000Z',
    updatedAt: '2026-08-04T00:00:00.000Z',
    algorithmVersion: 'local-smart-collections-v1',
  }]),
  reconcileCollectionSuggestions: jest.fn(({history, localSuggestions = [], cloudSuggestions = []}) => [
    ...history,
    ...localSuggestions,
    ...cloudSuggestions,
  ]),
}));

jest.mock('@/services/collections/cloudCollectionSuggestions', () => ({
  requestCloudCollectionSuggestions: jest.fn(async () => { throw Object.assign(new Error('timeout'), {code: 'timeout', recoverable: true}); }),
}));

jest.mock('@/services/collections/collectionAssignment', () => ({
  recommendExistingCollections: jest.fn(async () => new Map()),
}));

import {useAppStore} from '@/stores/useAppStore';
import {requestCloudCollectionSuggestions} from '@/services/collections/cloudCollectionSuggestions';
import {defaultAppSettings} from '@/utils/settingsMigration';
import type {ScreenshotItem} from '@/types';

const shots: ScreenshotItem[] = Array.from({length: 10}, (_, index) => ({
  id: `s${index}`,
  imageUri: `file:///s${index}.png`,
  title: `Japan ${index}`,
  extractedText: 'Tokyo Japan',
  tags: ['japan'],
  source: 'browser',
  status: 'inbox',
  isFavorite: false,
  createdAt: '2026-08-04T00:00:00.000Z',
  updatedAt: '2026-08-04T00:00:00.000Z',
}));

beforeEach(() => {
  jest.clearAllMocks();
  useAppStore.setState({
    screenshots: shots,
    collections: [],
    suggestedCollections: [],
    collectionFeedback: [],
    organizationEvents: [],
    settings: {...defaultAppSettings, cloudAnalysisEnabled: true, cloudCollectionSuggestionsEnabled: true},
    hydrated: false,
    collectionSuggestionsDirty: true,
    collectionSuggestionGenerating: false,
    collectionSuggestionError: undefined,
  });
});

test('cloud timeout keeps deterministic local suggestions', async () => {
  const result = await useAppStore.getState().generateCollectionSuggestions({force: true});
  expect(requestCloudCollectionSuggestions).toHaveBeenCalledTimes(1);
  expect(result.map(item => item.id)).toContain('local-japan');
  expect(useAppStore.getState().collectionSuggestionError).toMatch(/Local suggestions were kept/u);
});

test('cloud-disabled generation remains fully local and makes no cloud request', async () => {
  useAppStore.setState(state => ({settings: {...state.settings, cloudCollectionSuggestionsEnabled: false}, collectionSuggestionsDirty: true}));
  const result = await useAppStore.getState().generateCollectionSuggestions({force: true});
  expect(requestCloudCollectionSuggestions).not.toHaveBeenCalled();
  expect(result).toHaveLength(1);
});
