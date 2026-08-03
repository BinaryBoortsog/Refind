import {clearScreenshotFeatureCache, extractScreenshotFeatures} from '@/services/collections/featureExtractor';

describe('collection feature cache', () => {
  beforeEach(clearScreenshotFeatureCache);

  test('reuses unchanged extracted features and invalidates when metadata changes', () => {
    const original = {id: 'one', title: 'Japan travel', tags: ['travel'], updatedAt: '2026-08-04T00:00:00.000Z'};
    const first = extractScreenshotFeatures(original);
    const reused = extractScreenshotFeatures({...original});
    const changed = extractScreenshotFeatures({...original, title: 'Work document'});

    expect(reused).toBe(first);
    expect(changed).not.toBe(first);
    expect(changed.tokens.map(item => item.token)).toContain('work');
    expect(changed.tokens.map(item => item.token)).not.toContain('japan');
  });
});
