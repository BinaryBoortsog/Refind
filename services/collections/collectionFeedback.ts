import type {CollectionFeedback, SuggestedCollection} from '@/types';
import {SMART_COLLECTION_CONFIG} from './config';
import {areCollectionNamesSimilar, tokenSetSimilarity} from './collectionSimilarity';

export type CollectionSuggestionEvidence = {
  proposedName: string;
  keywords: readonly string[];
};

export type DismissalCooldownOptions = {
  cooldownDays?: number;
  nameSimilarityThreshold?: number;
  keywordSimilarityThreshold?: number;
};

function evidenceMatches(
  candidate: CollectionSuggestionEvidence,
  dismissed: CollectionSuggestionEvidence,
  options: Required<DismissalCooldownOptions>,
): boolean {
  if (areCollectionNamesSimilar(candidate.proposedName, dismissed.proposedName, options.nameSimilarityThreshold)) return true;
  return dismissed.keywords.length > 0
    && tokenSetSimilarity([...candidate.keywords], [...dismissed.keywords]) >= options.keywordSimilarityThreshold;
}

function isDuringCooldown(value: string | undefined, nowMs: number, cooldownMs: number): boolean {
  if (!value) return false;
  const occurredAt = Date.parse(value);
  if (!Number.isFinite(occurredAt)) return false;
  const elapsed = nowMs - occurredAt;
  return elapsed >= 0 && elapsed < cooldownMs;
}

/**
 * Apply the same local dismissal policy to deterministic and cloud proposals.
 * Persisted dismissed proposal history is a defensive fallback for interrupted
 * writes where the corresponding feedback record is absent.
 */
export function isCollectionSuggestionInDismissalCooldown(
  candidate: CollectionSuggestionEvidence,
  feedback: readonly CollectionFeedback[],
  history: readonly SuggestedCollection[],
  now: Date,
  options: DismissalCooldownOptions = {},
): boolean {
  const resolved: Required<DismissalCooldownOptions> = {
    cooldownDays: options.cooldownDays ?? SMART_COLLECTION_CONFIG.dismissalCooldownDays,
    nameSimilarityThreshold: options.nameSimilarityThreshold ?? SMART_COLLECTION_CONFIG.nearDuplicateNameSimilarity,
    keywordSimilarityThreshold: options.keywordSimilarityThreshold ?? 0.34,
  };
  const cooldownMs = resolved.cooldownDays * 24 * 60 * 60 * 1000;
  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs) || cooldownMs < 0) return false;

  if (feedback.some(item => item.decision === 'dismissed'
    && isDuringCooldown(item.createdAt, nowMs, cooldownMs)
    && evidenceMatches(candidate, {
      proposedName: item.proposedName || '',
      keywords: item.evidenceKeywords || [],
    }, resolved))) return true;

  return history.some(item => item.status === 'dismissed'
    && isDuringCooldown(item.dismissedAt || item.updatedAt, nowMs, cooldownMs)
    && evidenceMatches(candidate, item, resolved));
}
