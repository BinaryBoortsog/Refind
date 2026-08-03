import {reconcileCollectionSuggestions} from '@/services/collections';
import type {SuggestedCollection, SuggestedCollectionStatus} from '@/types';

const OLD = '2026-06-01T00:00:00.000Z';
const NOW = '2026-08-04T00:00:00.000Z';

function suggestion(
  id: string,
  name: string,
  patch: Partial<SuggestedCollection> = {},
): SuggestedCollection {
  const screenshotIds = patch.screenshotIds ?? [`${id}-1`, `${id}-2`, `${id}-3`];
  return {
    id,
    proposedName: name,
    normalizedName: name.toLocaleLowerCase('en-US'),
    screenshotIds,
    evidenceCount: screenshotIds.length,
    confidence: 0.8,
    keywords: [name.toLocaleLowerCase('en-US')],
    reasons: [`${screenshotIds.length} screenshots support ${name}.`],
    status: 'pending',
    createdAt: OLD,
    updatedAt: OLD,
    algorithmVersion: 'test-v1',
    ...patch,
  };
}

function byStatus(
  suggestions: readonly SuggestedCollection[],
  status: SuggestedCollectionStatus,
): SuggestedCollection[] {
  return suggestions.filter(item => item.status === status);
}

describe('Smart Collection suggestion reconciliation', () => {
  test('refreshes pending evidence in place when meaningful keywords still support the theme', () => {
    const pending = suggestion('history-japan', 'Japan inspiration', {
      screenshotIds: ['old-a', 'old-b', 'old-c'],
      keywords: ['japan', 'tokyo', 'hotel'],
      confidence: 0.72,
    });
    const fresh = suggestion('cloud-tokyo', 'Tokyo itinerary', {
      screenshotIds: ['new-c', 'new-a', 'new-b', 'new-d'],
      keywords: ['japan', 'tokyo', 'rail'],
      reasons: ['Four current screenshots contain a Japan itinerary.'],
      confidence: 0.91,
      createdAt: NOW,
      updatedAt: NOW,
      algorithmVersion: 'cloud-v2',
    });

    const reconciled = reconcileCollectionSuggestions({
      history: [pending],
      cloudSuggestions: [fresh],
    }, {now: NOW});

    expect(reconciled).toHaveLength(1);
    expect(reconciled[0]).toMatchObject({
      id: 'history-japan',
      proposedName: 'Japan inspiration',
      screenshotIds: ['new-a', 'new-b', 'new-c', 'new-d'],
      evidenceCount: 4,
      confidence: 0.91,
      keywords: ['japan', 'tokyo', 'rail'],
      reasons: ['Four current screenshots contain a Japan itinerary.'],
      status: 'pending',
      createdAt: OLD,
      updatedAt: NOW,
      algorithmVersion: 'cloud-v2',
    });
  });

  test('expires semantically stale pending proposals while preserving reviewed and snoozed history', () => {
    const pending = suggestion('old-japan', 'Japan trip', {keywords: ['japan', 'tokyo']});
    const accepted = suggestion('accepted-work', 'Work documents', {status: 'accepted'});
    const dismissed = suggestion('dismissed-cafe', 'Cafe ideas', {
      status: 'dismissed',
      dismissedAt: '2026-07-01T00:00:00.000Z',
    });
    const snoozed = suggestion('snoozed-books', 'Reading list', {
      status: 'snoozed',
      snoozedUntil: '2026-09-01T00:00:00.000Z',
    });
    const freshFitness = suggestion('fresh-fitness', 'Fitness plans', {
      keywords: ['fitness', 'training'],
      createdAt: NOW,
    });

    const reconciled = reconcileCollectionSuggestions({
      history: [pending, accepted, dismissed, snoozed],
      localSuggestions: [freshFitness],
    }, {now: NOW});

    expect(reconciled.find(item => item.id === pending.id)).toMatchObject({
      status: 'expired',
      updatedAt: NOW,
    });
    expect(reconciled.find(item => item.id === accepted.id)).toEqual(accepted);
    expect(reconciled.find(item => item.id === dismissed.id)).toEqual(dismissed);
    expect(reconciled.find(item => item.id === snoozed.id)).toEqual(snoozed);
    expect(reconciled.find(item => item.id === freshFitness.id)?.status).toBe('pending');
  });

  test('does not refresh stale wording from screenshot overlap alone', () => {
    const screenshotIds = ['shared-a', 'shared-b', 'shared-c'];
    const oldJapanTheme = suggestion('old-japan-theme', 'Japan trip', {
      screenshotIds,
      keywords: ['japan', 'tokyo', 'travel'],
      confidence: 0.88,
    });
    const currentWorkTheme = suggestion('fresh-work-theme', 'Work documents', {
      screenshotIds,
      keywords: ['work', 'invoice', 'project'],
      confidence: 0.9,
      createdAt: NOW,
    });

    const reconciled = reconcileCollectionSuggestions({
      history: [oldJapanTheme],
      localSuggestions: [currentWorkTheme],
    }, {now: NOW});

    expect(reconciled.find(item => item.id === oldJapanTheme.id)).toMatchObject({
      proposedName: 'Japan trip',
      status: 'expired',
      updatedAt: NOW,
    });
    expect(reconciled.find(item => item.id === currentWorkTheme.id)).toMatchObject({
      proposedName: 'Work documents',
      status: 'pending',
    });
  });

  test('dedupes local and cloud candidates with highly similar screenshot sets even when names differ', () => {
    const local = suggestion('local-tokyo', 'Tokyo itinerary', {
      screenshotIds: ['a', 'b', 'c', 'd'],
      keywords: ['tokyo', 'rail'],
      confidence: 0.82,
      createdAt: NOW,
    });
    const cloud = suggestion('cloud-japan', 'Japan holiday', {
      screenshotIds: ['a', 'b', 'c', 'd'],
      keywords: ['japan', 'hotel'],
      confidence: 0.9,
      createdAt: NOW,
    });

    const reconciled = reconcileCollectionSuggestions({
      history: [],
      localSuggestions: [local],
      cloudSuggestions: [cloud],
    }, {now: NOW});

    expect(byStatus(reconciled, 'pending')).toHaveLength(1);
    expect(byStatus(reconciled, 'pending')[0].id).toBe('cloud-japan');
  });

  test.each(['dismissed', 'expired'] as const)(
    'allows an upstream cooldown-approved %s theme to return under a unique ID',
    status => {
      const reviewed = suggestion('stable-theme-id', 'Japan trip', {
        status,
        keywords: ['japan', 'travel'],
        dismissedAt: status === 'dismissed' ? '2026-06-01T00:00:00.000Z' : undefined,
      });
      // The local engine intentionally uses a stable semantic ID. Reconciliation
      // must retain history and collision-proof the newly permitted proposal.
      const afterCooldown = suggestion('stable-theme-id', 'Japan trips', {
        keywords: ['japan', 'travel'],
        confidence: 0.93,
        createdAt: NOW,
      });

      const reconciled = reconcileCollectionSuggestions({
        history: [reviewed],
        localSuggestions: [afterCooldown],
      }, {now: NOW});
      const returned = byStatus(reconciled, 'pending');

      expect(reconciled.find(item => item.status === status)).toEqual(reviewed);
      expect(returned).toHaveLength(1);
      expect(returned[0].id).not.toBe(reviewed.id);
      expect(new Set(reconciled.map(item => item.id)).size).toBe(reconciled.length);
    },
  );

  test('globally caps refreshed and new pending proposals by confidence then evidence', () => {
    const incumbent = suggestion('incumbent', 'Recipe ideas', {
      screenshotIds: ['r1', 'r2', 'r3'],
      keywords: ['recipe', 'cooking'],
      confidence: 0.7,
    });
    const refreshedIncumbent = suggestion('fresh-recipes', 'Recipes', {
      screenshotIds: ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'],
      keywords: ['recipe', 'cooking'],
      confidence: 0.7,
      createdAt: NOW,
    });
    const highestConfidence = suggestion('highest', 'Architecture notes', {
      screenshotIds: ['a1', 'a2', 'a3'],
      keywords: ['architecture', 'buildings'],
      confidence: 0.96,
      createdAt: NOW,
    });
    const mostEvidenceAtTie = suggestion('tie-more-evidence', 'Garden plans', {
      screenshotIds: ['g1', 'g2', 'g3', 'g4', 'g5'],
      keywords: ['garden', 'plants'],
      confidence: 0.9,
      createdAt: NOW,
    });
    const lessEvidenceAtTie = suggestion('tie-less-evidence', 'Music practice', {
      screenshotIds: ['m1', 'm2', 'm3'],
      keywords: ['music', 'piano'],
      confidence: 0.9,
      createdAt: NOW,
    });
    const dismissed = suggestion('history-dismissed', 'Old cafes', {status: 'dismissed'});

    const reconciled = reconcileCollectionSuggestions({
      history: [incumbent, dismissed],
      localSuggestions: [lessEvidenceAtTie, refreshedIncumbent, highestConfidence],
      cloudSuggestions: [mostEvidenceAtTie],
    }, {now: NOW, maxPendingSuggestions: 2});

    expect(byStatus(reconciled, 'pending').map(item => item.id).sort()).toEqual(
      ['highest', 'tie-more-evidence'].sort(),
    );
    expect(reconciled.find(item => item.id === incumbent.id)?.status).toBe('expired');
    expect(reconciled.find(item => item.id === dismissed.id)).toEqual(dismissed);
  });
});
