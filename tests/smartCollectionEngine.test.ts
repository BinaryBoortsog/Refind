import type {Collection, CollectionFeedback, ScreenshotItem} from '@/types';
import {
  areCollectionNamesSimilar,
  collectionNameSimilarity,
  generateSmartCollectionSuggestions,
  normalizeCollectionName,
  tokenSetSimilarity,
  tokenizeCollectionText,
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

const noiseWords = ['aster', 'birch', 'cedar', 'dahlia', 'elm', 'fir', 'ginger'];

function libraryWithEnglishTheme(): ScreenshotItem[] {
  const themed = [1, 2, 3].map(index => screenshot(`japan-${index}`, {
    title: `Japan travel guide ${index}`,
    extractedText: index === 1 ? 'Tokyo hotel booking' : index === 2 ? 'Kyoto railway pass' : 'Shibuya map',
    tags: ['Japan', 'travel'],
  }));
  return [...themed, ...noiseWords.map(word => screenshot(`noise-${word}`, {title: word}))];
}

function feedback(patch: Partial<CollectionFeedback>): CollectionFeedback {
  return {
    id: 'feedback-1',
    screenshotIds: ['japan-1', 'japan-2', 'japan-3'],
    decision: 'dismissed',
    createdAt: '2026-07-25T00:00:00.000Z',
    algorithmVersion: 'local-smart-collections-v1',
    ...patch,
  };
}

describe('collection text extraction', () => {
  test('preserves English, Korean, mixed terms, and meaningful numbers', () => {
    const tokens = tokenizeCollectionText('서울맛집 React Native 아이폰15 가격비교 2026')
      .map(item => item.token);

    expect(tokens).toEqual(expect.arrayContaining([
      '서울맛집', '서울', 'react', 'native', '아이폰', '15', '가격비교', '2026',
    ]));
  });

  test('normalizes plural, punctuation, separator, and word-order variants conservatively', () => {
    expect(normalizeCollectionName('  Japan---Trips ')).toBe('japan travel');
    expect(areCollectionNamesSimilar('Japan Trip', 'Trip to Japan')).toBe(true);
    expect(areCollectionNamesSimilar('Japan Trip', 'Japan-travel')).toBe(true);
    expect(areCollectionNamesSimilar('Travel', 'Travel ideas')).toBe(true);
    expect(areCollectionNamesSimilar('Travel', 'Places to travel')).toBe(true);
    expect(areCollectionNamesSimilar('Travel', 'Japan travel')).toBe(false);
    expect(collectionNameSimilarity('Work documents', 'Workout plans')).toBe(0);
    expect(tokenSetSimilarity(['jr', 'pass'], ['JR Pass'])).toBe(1);
  });
});

describe('deterministic local Smart Collections engine', () => {
  test('does not suggest collections with fewer than the configured minimum screenshots', async () => {
    const screenshots = libraryWithEnglishTheme().slice(0, 9);
    await expect(generateSmartCollectionSuggestions(screenshots, [], [], {now: NOW})).resolves.toEqual([]);
  });

  test('suggests a strong repeated English theme with explainable evidence', async () => {
    const suggestions = await generateSmartCollectionSuggestions(libraryWithEnglishTheme(), [], [], {now: NOW});

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({
      proposedName: 'Japan trip',
      evidenceCount: 3,
      screenshotIds: ['japan-1', 'japan-2', 'japan-3'],
      status: 'pending',
      algorithmVersion: 'local-smart-collections-v1',
    });
    expect(suggestions[0].confidence).toBeGreaterThanOrEqual(0.76);
    expect(suggestions[0].keywords).toEqual(expect.arrayContaining(['japan', 'travel']));
    expect(suggestions[0].reasons[0]).toMatch(/3 screenshots repeatedly mention/i);
  });

  test('can suggest one strong theme that covers the entire cold-start library', async () => {
    const screenshots = Array.from({length: 12}, (_, index) => screenshot(`all-japan-${index}`, {
      title: `Japan travel plan ${index + 1}`,
      extractedText: index % 2 === 0 ? 'Tokyo hotel itinerary' : 'Kyoto train itinerary',
      tags: ['Japan', 'travel'],
    }));

    const suggestions = await generateSmartCollectionSuggestions(screenshots, [], [], {now: NOW});

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toEqual(expect.objectContaining({
      proposedName: 'Japan trip',
      screenshotIds: screenshots.map(item => item.id).sort((a, b) => a.localeCompare(b, 'en')),
      evidenceCount: 12,
    }));
  });

  test('uses assigned screenshots for library maturity without proposing to overwrite them', async () => {
    const unassigned = [1, 2, 3].map(index => screenshot(`new-japan-${index}`, {
      title: `Japan travel plan ${index}`,
      tags: ['Japan', 'travel'],
    }));
    const assigned = Array.from({length: 17}, (_, index) => screenshot(`assigned-${index}`, {
      title: `Unique reference ${index}`,
      collectionId: 'existing-study',
      status: 'organized',
    }));

    const suggestions = await generateSmartCollectionSuggestions([...unassigned, ...assigned], [], [], {now: NOW});

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].screenshotIds).toEqual(['new-japan-1', 'new-japan-2', 'new-japan-3']);
    expect(suggestions[0].screenshotIds).not.toEqual(expect.arrayContaining(['assigned-0']));
  });

  test('supports repeated Korean themes', async () => {
    const themed = [1, 2, 3].map(index => screenshot(`seoul-${index}`, {
      title: `서울 맛집 추천 ${index}`,
      tags: ['서울', '맛집'],
    }));
    const unrelated = ['책장', '운동', '꽃다발', '구름', '자전거', '연필', '음악']
      .map(word => screenshot(`ko-${word}`, {title: word}));
    const suggestions = await generateSmartCollectionSuggestions([...themed, ...unrelated], [], [], {now: NOW});

    expect(suggestions.some(item => item.proposedName === '서울 맛집')).toBe(true);
    expect(suggestions[0].keywords).toEqual(expect.arrayContaining(['서울', '맛집']));
  });

  test('turns repeated unspaced Korean evidence into a non-duplicated readable name', async () => {
    const themed = [1, 2, 3].map(index => screenshot(`unspaced-seoul-${index}`, {
      title: `서울맛집 추천${index}`,
      tags: ['서울맛집'],
    }));
    const unrelated = noiseWords.map(word => screenshot(`unspaced-noise-${word}`, {title: word}));

    const suggestions = await generateSmartCollectionSuggestions([...themed, ...unrelated], [], [], {now: NOW});

    expect(suggestions.some(item => item.proposedName === '서울 맛집')).toBe(true);
    expect(suggestions.every(item => item.proposedName !== '서울맛집 맛집')).toBe(true);
  });

  test('supports mixed Korean and English themes', async () => {
    const themed = [1, 2, 3].map(index => screenshot(`react-${index}`, {
      title: `React Native 공부 tutorial ${index}`,
      tags: ['React Native', '공부'],
    }));
    const unrelated = noiseWords.map(word => screenshot(`mixed-${word}`, {title: word}));
    const suggestions = await generateSmartCollectionSuggestions([...themed, ...unrelated], [], [], {now: NOW});

    expect(suggestions.some(item => item.proposedName === 'React Native learning')).toBe(true);
  });

  test('ignores low-confidence repetition found only in OCR text', async () => {
    const weak = [1, 2, 3].map(index => screenshot(`weak-${index}`, {
      title: noiseWords[index],
      extractedText: 'receipt order banana confirmation',
    }));
    const unrelated = noiseWords.slice(3).map(word => screenshot(`weak-noise-${word}`, {title: word}));
    while (weak.length + unrelated.length < 10) unrelated.push(screenshot(`extra-${unrelated.length}`, {title: `unique${unrelated.length}`}));

    await expect(generateSmartCollectionSuggestions([...weak, ...unrelated], [], [], {now: NOW})).resolves.toEqual([]);
  });

  test('does not use normal camera filenames as collection evidence', async () => {
    const cameraPhotos = Array.from({length: 10}, (_, index) => screenshot(`camera-${index}`, {
      imageUri: `file:///DCIM/Camera/IMG_20260804_${1000 + index}.jpg`,
      fileName: `IMG_20260804_${1000 + index}.jpg`,
      importOrigin: 'photo-library',
    }));

    await expect(generateSmartCollectionSuggestions(cameraPhotos, [], [], {now: NOW})).resolves.toEqual([]);
  });

  test('does not recreate a near-duplicate existing or archived collection', async () => {
    const existing: Collection = {
      id: 'collection-japan',
      name: 'Japan Trips',
      normalizedName: normalizeCollectionName('Japan Trips'),
      source: 'user',
      keywords: ['japan', 'travel'],
      aliases: ['Trip to Japan'],
      createdAt: NOW,
      updatedAt: NOW,
      isArchived: true,
    };

    await expect(generateSmartCollectionSuggestions(
      libraryWithEnglishTheme(), [existing], [], {now: NOW},
    )).resolves.toEqual([]);
  });

  test('respects a recent dismissal cooldown but permits a theme after cooldown', async () => {
    const recentDismissal = feedback({
      proposedName: 'Japan trip',
      evidenceKeywords: ['japan', 'travel'],
    });
    await expect(generateSmartCollectionSuggestions(
      libraryWithEnglishTheme(), [], [recentDismissal], {now: NOW},
    )).resolves.toEqual([]);

    const oldDismissal = feedback({
      proposedName: 'Japan trip',
      evidenceKeywords: ['japan', 'travel'],
      createdAt: '2026-06-01T00:00:00.000Z',
    });
    const afterCooldown = await generateSmartCollectionSuggestions(
      libraryWithEnglishTheme(), [], [oldDismissal], {now: NOW},
    );
    expect(afterCooldown).toHaveLength(1);
  });

  test('learns a user-preferred name from rename feedback', async () => {
    const rename = feedback({
      decision: 'renamed',
      proposedName: 'Japan trip',
      finalCollectionName: 'My Japan plans',
      evidenceKeywords: ['japan', 'travel'],
    });
    const suggestions = await generateSmartCollectionSuggestions(
      libraryWithEnglishTheme(), [], [rename], {now: NOW},
    );

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].proposedName).toBe('My Japan plans');
  });

  test('is deterministic and never calls cloud services', async () => {
    const previousFetch = globalThis.fetch;
    const fetchMock = jest.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    try {
      const forward = await generateSmartCollectionSuggestions(libraryWithEnglishTheme(), [], [], {now: NOW});
      const reverse = await generateSmartCollectionSuggestions(
        [...libraryWithEnglishTheme()].reverse(), [], [], {now: NOW},
      );
      expect(reverse).toEqual(forward);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = previousFetch;
    }
  });
});
