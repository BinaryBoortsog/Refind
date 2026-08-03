import type {Collection, CollectionFeedback, ScreenshotItem} from '@/types';
import {
  COLLECTION_ASSIGNMENT_ALGORITHM_VERSION,
  recommendExistingCollection,
  recommendExistingCollections,
} from '@/services/collections';

const NOW = '2026-08-04T00:00:00.000Z';

function screenshot(id: string, patch: Partial<ScreenshotItem> = {}): ScreenshotItem {
  return {
    id,
    imageUri: `file:///screenshots/${id}.png`,
    title: '',
    extractedText: '',
    tags: [],
    source: 'unknown',
    status: 'inbox',
    isFavorite: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...patch,
  };
}

function collection(id: string, name: string, patch: Partial<Collection> = {}): Collection {
  return {
    id,
    name,
    normalizedName: name.toLocaleLowerCase('en-US'),
    source: 'user',
    createdAt: NOW,
    updatedAt: NOW,
    ...patch,
  };
}

function assignedJapanScreenshots(): ScreenshotItem[] {
  return [
    screenshot('japan-1', {
      collectionId: 'japan-trip',
      title: 'Tokyo hotel and Japan travel plan',
      extractedText: 'Shibuya hotel booking',
      tags: ['Japan', 'travel'],
      detectedPlace: 'Tokyo',
      status: 'organized',
    }),
    screenshot('japan-2', {
      collectionId: 'japan-trip',
      title: 'Tokyo rail pass for Japan trip',
      extractedText: 'JR Pass travel booking',
      tags: ['Japan', 'travel'],
      detectedPlace: 'Tokyo',
      status: 'organized',
    }),
    screenshot('japan-3', {
      collectionId: 'japan-trip',
      title: 'Japan travel ideas and Tokyo restaurants',
      tags: ['Japan', 'travel'],
      detectedPlace: 'Tokyo',
      status: 'organized',
    }),
  ];
}

describe('existing collection assignment recommendation', () => {
  test('prefers a related accepted collection and explains the metadata overlap', () => {
    const candidate = screenshot('new-japan', {
      title: 'Tokyo hotel for my Japan travel plan',
      tags: ['Japan', 'travel'],
      detectedPlace: 'Tokyo',
    });
    const collections = [
      collection('japan-trip', 'Japan trip', {
        source: 'learned',
        acceptedAt: NOW,
        keywords: ['Japan', 'travel', 'Tokyo'],
        aliases: ['Trip to Japan'],
      }),
      collection('japan-plans', 'Japan plans', {
        keywords: ['Japan', 'travel', 'Tokyo'],
      }),
      collection('recipes', 'Korean recipes', {keywords: ['recipe', 'cooking']}),
    ];
    const competingHistory = assignedJapanScreenshots().map(item => ({
      ...item,
      id: `plans-${item.id}`,
      collectionId: 'japan-plans',
    }));
    const acceptedFeedback: CollectionFeedback = {
      id: 'feedback-accepted-japan-trip',
      screenshotIds: [],
      proposedName: 'Japan trip',
      selectedCollectionId: 'japan-trip',
      decision: 'accepted',
      evidenceKeywords: ['Japan', 'travel', 'Tokyo'],
      createdAt: NOW,
      algorithmVersion: COLLECTION_ASSIGNMENT_ALGORITHM_VERSION,
    };

    const recommendation = recommendExistingCollection(
      candidate,
      [...assignedJapanScreenshots(), ...competingHistory, candidate],
      collections,
      [acceptedFeedback],
    );

    expect(recommendation).toMatchObject({collectionId: 'japan-trip'});
    expect(recommendation?.confidence).toBeGreaterThanOrEqual(0.64);
    expect(recommendation?.overlapKeywords).toEqual(expect.arrayContaining(['japan', 'travel', 'tokyo']));
    expect(recommendation?.reason).toMatch(/Japan trip.*screenshots already organized there/i);
    expect(recommendation?.reason).toMatch(/earlier organization choices/i);
  });

  test('returns no recommendation for an unrelated screenshot', () => {
    const candidate = screenshot('new-unrelated', {
      title: 'Strength training schedule',
      extractedText: 'Monday squats and deadlifts',
      tags: ['fitness'],
    });
    const japan = collection('japan-trip', 'Japan trip', {
      keywords: ['Japan', 'travel', 'Tokyo'],
    });

    expect(recommendExistingCollection(
      candidate,
      [...assignedJapanScreenshots(), candidate],
      [japan],
      [],
    )).toBeNull();
  });

  test('ignores archived collections even when they are the strongest match', () => {
    const candidate = screenshot('new-japan', {
      title: 'Tokyo Japan travel hotel',
      tags: ['Japan', 'travel'],
    });
    const archived = collection('japan-trip', 'Japan trip', {
      keywords: ['Japan', 'travel', 'Tokyo'],
      isArchived: true,
      archivedAt: '2026-08-01T00:00:00.000Z',
    });

    expect(recommendExistingCollection(
      candidate,
      [...assignedJapanScreenshots(), candidate],
      [archived],
      [],
    )).toBeNull();
  });

  test('returns zero or one primary recommendation and never assigns an already assigned screenshot', () => {
    const candidate = screenshot('new-seoul', {
      title: '서울 맛집 카페 추천',
      tags: ['서울', '맛집'],
      detectedPlace: '서울',
    });
    const seoul = collection('seoul-food', '서울 맛집', {
      keywords: ['서울', '맛집', '카페'],
    });
    const history = [1, 2, 3].map(index => screenshot(`seoul-${index}`, {
      collectionId: 'seoul-food',
      title: `서울 맛집 카페 ${index}`,
      tags: ['서울', '맛집'],
      status: 'organized',
    }));

    const result = recommendExistingCollection(candidate, [...history, candidate], [seoul], []);
    expect(result).not.toBeNull();
    expect(Array.isArray(result)).toBe(false);
    expect(result?.collectionId).toBe('seoul-food');

    expect(recommendExistingCollection(
      {...candidate, collectionId: 'seoul-food'},
      history,
      [seoul],
      [],
    )).toBeNull();
  });

  test('uses changed-assignment feedback to boost the chosen collection and penalize the correction', () => {
    const candidate = screenshot('new-react', {
      title: 'React Native Expo TypeScript 공부',
      tags: ['React Native', 'TypeScript'],
    });
    const work = collection('a-work', 'Work', {
      keywords: ['React Native', 'Expo', 'TypeScript'],
    });
    const study = collection('b-study', 'Study', {
      keywords: ['React Native', 'Expo', 'TypeScript'],
    });
    const sharedHistory = [
      ...[1, 2].map(index => screenshot(`work-${index}`, {
        collectionId: 'a-work',
        title: `React Native Expo TypeScript ${index}`,
        tags: ['React Native', 'TypeScript'],
        status: 'organized',
      })),
      ...[1, 2].map(index => screenshot(`study-${index}`, {
        collectionId: 'b-study',
        title: `React Native Expo TypeScript ${index}`,
        tags: ['React Native', 'TypeScript'],
        status: 'organized',
      })),
    ];
    const correction: CollectionFeedback = {
      id: 'feedback-change-work-to-study',
      screenshotIds: [],
      proposedName: 'Work',
      selectedCollectionId: 'b-study',
      finalCollectionName: 'Study',
      decision: 'changed',
      evidenceKeywords: ['React Native', 'Expo', 'TypeScript'],
      createdAt: NOW,
      algorithmVersion: COLLECTION_ASSIGNMENT_ALGORITHM_VERSION,
    };

    const withoutCorrection = recommendExistingCollection(
      candidate,
      [...sharedHistory, candidate],
      [work, study],
      [],
    );
    expect(withoutCorrection).toBeNull();

    const corrected = recommendExistingCollection(
      candidate,
      [...sharedHistory, candidate],
      [work, study],
      [correction],
    );
    expect(corrected?.collectionId).toBe('b-study');
    expect(corrected?.reason).toMatch(/earlier organization choices/i);
  });

  test('batch matching reuses prepared library profiles and still returns zero or one result per screenshot', async () => {
    const first = screenshot('new-japan-1', {title: 'Tokyo Japan hotel', tags: ['Japan'], detectedPlace: 'Tokyo'});
    const second = screenshot('new-japan-2', {title: 'Kyoto Japan railway', tags: ['Japan'], detectedPlace: 'Kyoto'});
    const library = [...assignedJapanScreenshots(), first, second];

    const results = await recommendExistingCollections(
      library,
      [collection('japan-trip', 'Japan trip', {keywords: ['Japan', 'Tokyo', 'Kyoto']})],
      [],
      {batchSize: 1},
    );

    expect(results.get(first.id)?.collectionId).toBe('japan-trip');
    expect(results.get(second.id)?.collectionId).toBe('japan-trip');
    expect(results.has('japan-1')).toBe(false);
  });
});
