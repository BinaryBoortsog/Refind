import {isCollectionSuggestionInDismissalCooldown} from '@/services/collections/collectionFeedback';
import type {CollectionFeedback, SuggestedCollection} from '@/types';

const NOW = new Date('2026-08-04T00:00:00.000Z');
const candidate = {proposedName: 'Japan trip', keywords: ['japan', 'travel']};

describe('collection dismissal cooldown', () => {
  test('suppresses matching cloud/local evidence using recent feedback', () => {
    const feedback: CollectionFeedback = {
      id: 'feedback-1',
      screenshotIds: ['a', 'b', 'c'],
      decision: 'dismissed',
      proposedName: 'Japan trips',
      evidenceKeywords: ['japan', 'travel'],
      createdAt: '2026-07-20T00:00:00.000Z',
      algorithmVersion: 'test-v1',
    };

    expect(isCollectionSuggestionInDismissalCooldown(candidate, [feedback], [], NOW)).toBe(true);
  });

  test('uses dismissed proposal history defensively and releases it after cooldown', () => {
    const dismissed = {
      id: 'dismissed-1', proposedName: 'Japan travel', normalizedName: 'japan travel',
      screenshotIds: ['a', 'b', 'c'], evidenceCount: 3, confidence: 0.8,
      keywords: ['japan', 'travel'], reasons: ['Repeated evidence'], status: 'dismissed',
      createdAt: '2026-06-01T00:00:00.000Z', updatedAt: '2026-07-20T00:00:00.000Z',
      dismissedAt: '2026-07-20T00:00:00.000Z', algorithmVersion: 'test-v1',
    } satisfies SuggestedCollection;

    expect(isCollectionSuggestionInDismissalCooldown(candidate, [], [dismissed], NOW)).toBe(true);
    expect(isCollectionSuggestionInDismissalCooldown(candidate, [], [dismissed], new Date('2026-09-01T00:00:00.000Z'))).toBe(false);
  });
});
