import {
  buildCloudCollectionRequest,
  CloudCollectionSuggestionError,
  requestCloudCollectionSuggestions,
  validateCloudCollectionResponse,
} from '@/services/collections/cloudCollectionSuggestions';
import type {Collection, ScreenshotItem} from '@/types';

const now = '2026-08-04T00:00:00.000Z';

function screenshot(
  id: string,
  title: string,
  extractedText: string,
  tags: string[],
  extra: Partial<ScreenshotItem> = {},
): ScreenshotItem {
  return {
    id,
    imageUri: `file:///private/${id}.jpg`,
    thumbnailUri: `file:///private/${id}-thumb.jpg`,
    title,
    extractedText,
    tags,
    source: 'browser',
    sourceUrl: 'https://private.example/path',
    userNote: 'This note stays on device',
    status: 'inbox',
    isFavorite: false,
    createdAt: now,
    updatedAt: now,
    ...extra,
  };
}

function collection(name: string): Collection {
  return {
    id: `collection-${name}`,
    name,
    normalizedName: name.toLocaleLowerCase('en-US'),
    source: 'user',
    createdAt: now,
    updatedAt: now,
  };
}

const japanScreenshots = [
  screenshot('a', 'Tokyo hotel booking', 'Japan Tokyo Shibuya hotel', ['Japan', 'hotel'], {
    detectedPlace: 'Tokyo',
  }),
  screenshot('b', 'Kyoto railway pass', 'Kyoto JR Pass itinerary', ['Kyoto', 'rail'], {
    detectedProduct: 'JR Pass',
  }),
  screenshot('c', 'Japan restaurant list', 'Osaka restaurants for the trip', ['Japan', 'food']),
];

const validResponse = {
  suggestions: [{
    name: 'Japan trip',
    screenshotIds: ['a', 'b', 'c'],
    keywords: ['Japan', 'Tokyo', 'Kyoto', 'JR Pass'],
    reason: 'These screenshots contain plans and bookings for Japan.',
    confidence: 0.86,
  }],
};

describe('cloud collection suggestion metadata boundary', () => {
  test('serializes compact metadata and never image fields or private notes', () => {
    const longOcr = `Japan ${'hotel '.repeat(150)}`;
    const payload = buildCloudCollectionRequest([
      screenshot('a', 'Tokyo hotel', longOcr, ['Japan'], {
        detectedPlace: 'Tokyo',
      }),
      japanScreenshots[1],
      japanScreenshots[2],
    ], [collection('Archived plans')], 3);

    expect(payload.metadataVersion).toBe('1');
    expect(payload.screenshots[0].textSnippet!.length).toBeLessThanOrEqual(600);
    expect(payload.screenshots[0].entities).toEqual({place: 'Tokyo'});
    expect(Object.keys(payload.screenshots[0]).sort()).toEqual(
      ['entities', 'id', 'tags', 'textSnippet', 'title'].sort(),
    );
    expect(JSON.stringify(payload)).not.toContain('imageUri');
    expect(JSON.stringify(payload)).not.toContain('thumbnailUri');
    expect(JSON.stringify(payload)).not.toContain('private.example');
    expect(JSON.stringify(payload)).not.toContain('This note stays on device');
  });

  test('requires enough metadata before making a request', () => {
    expect(() => buildCloudCollectionRequest(japanScreenshots.slice(0, 2), [], 3))
      .toThrow(CloudCollectionSuggestionError);
  });

  test('stops before authentication or networking when cloud consent is disabled', async () => {
    await expect(requestCloudCollectionSuggestions(japanScreenshots, [], {enabled: false}))
      .rejects.toMatchObject({code: 'disabled', recoverable: true});
  });
});

describe('cloud collection suggestion response validator', () => {
  const context = {
    screenshots: buildCloudCollectionRequest(japanScreenshots, [], 3).screenshots,
    collections: [] as Collection[],
    minimumEvidenceCount: 3,
    now,
  };

  test('accepts a strict valid response and creates pending suggestions', () => {
    const suggestions = validateCloudCollectionResponse(validResponse, context);

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({
      proposedName: 'Japan trip',
      normalizedName: 'japan travel',
      screenshotIds: ['a', 'b', 'c'],
      evidenceCount: 3,
      confidence: 0.86,
      status: 'pending',
      algorithmVersion: 'cloud-smart-collections-v1',
    });
  });

  test('accepts an empty strict response when evidence is weak', () => {
    expect(validateCloudCollectionResponse({suggestions: []}, context)).toEqual([]);
  });

  test('rejects unknown screenshot IDs', () => {
    const response = structuredClone(validResponse);
    response.suggestions[0].screenshotIds[2] = 'missing';
    expect(() => validateCloudCollectionResponse(response, context)).toThrow(/unknown screenshot ID/u);
  });

  test('rejects suggestions below the minimum evidence count', () => {
    const response = structuredClone(validResponse);
    response.suggestions[0].screenshotIds = ['a', 'b'];
    expect(() => validateCloudCollectionResponse(response, context)).toThrow(/invalid item count/u);
  });

  test('rejects duplicate and near-duplicate collection names', () => {
    expect(() => validateCloudCollectionResponse(validResponse, {
      ...context,
      collections: [collection('Japan trips')],
    })).toThrow(/duplicate/u);
  });

  test('rejects confidence outside zero to one', () => {
    const response = structuredClone(validResponse);
    response.suggestions[0].confidence = 1.4;
    expect(() => validateCloudCollectionResponse(response, context)).toThrow(/confidence/u);
  });

  test('rejects screenshots without matching metadata evidence', () => {
    const unrelated = screenshot('c', 'React Native tutorial', 'Expo TypeScript lesson', ['coding']);
    const unrelatedContext = {
      ...context,
      screenshots: buildCloudCollectionRequest(
        [japanScreenshots[0], japanScreenshots[1], unrelated],
        [],
        3,
      ).screenshots,
    };
    expect(() => validateCloudCollectionResponse(validResponse, unrelatedContext))
      .toThrow(/no matching evidence/u);
  });

  test('rejects extra response fields instead of partially trusting output', () => {
    const response = {
      ...validResponse,
      explanation: 'not part of the schema',
    };
    expect(() => validateCloudCollectionResponse(response, context)).toThrow(/envelope/u);
  });
});
