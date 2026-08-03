import type {SuggestedCollection} from '@/types';
import {SMART_COLLECTION_CONFIG} from './config';
import {
  collectionNameSimilarity,
  normalizeCollectionName,
  normalizedCollectionNameTokens,
} from './collectionSimilarity';

export type CollectionSuggestionReconciliationInput = {
  /** All previously persisted proposals, including reviewed history. */
  history: readonly SuggestedCollection[];
  /** Fresh pending proposals from the deterministic on-device engine. */
  localSuggestions?: readonly SuggestedCollection[];
  /** Fresh pending proposals from the optional cloud engine. */
  cloudSuggestions?: readonly SuggestedCollection[];
};

export type CollectionSuggestionReconciliationOptions = {
  /**
   * Reconciliation never reads the clock. A caller-supplied time keeps expiry,
   * refreshes, and collision IDs deterministic in tests and background jobs.
   */
  now: Date | string;
  maxPendingSuggestions?: number;
  nameSimilarityThreshold?: number;
  keywordOverlapThreshold?: number;
  screenshotSetSimilarityThreshold?: number;
};

/** Short aliases for callers that do not need the longer domain-prefixed names. */
export type SuggestionReconciliationInput = CollectionSuggestionReconciliationInput;
export type SuggestionReconciliationOptions = CollectionSuggestionReconciliationOptions;

type FreshSource = 'local' | 'cloud';

type FreshCandidate = {
  suggestion: SuggestedCollection;
  source: FreshSource;
  stableKey: string;
};

type SemanticMatch = {
  matches: boolean;
  textualMatch: boolean;
  signalCount: number;
  combinedScore: number;
  nameScore: number;
  keywordScore: number;
  screenshotScore: number;
};

type ActiveMatch = {
  historyIndex: number;
  candidateIndex: number;
  semantic: SemanticMatch;
};

type PendingSlot = {
  kind: 'history' | 'fresh';
  index: number;
  suggestion: SuggestedCollection;
  stableKey: string;
};

const DEFAULT_KEYWORD_OVERLAP_THRESHOLD = 0.5;

function clamp(value: number, minimum = 0, maximum = 1): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function fixedTimestamp(value: Date | string): string {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new TypeError('Collection suggestion reconciliation requires a valid fixed `now`.');
  }
  return date.toISOString();
}

function boundedThreshold(value: number | undefined, fallback: number, field: string): number {
  const resolved = value ?? fallback;
  if (!Number.isFinite(resolved) || resolved < 0 || resolved > 1) {
    throw new RangeError(`${field} must be between 0 and 1.`);
  }
  return resolved;
}

function boundedMaximum(value: number | undefined): number {
  const resolved = value ?? SMART_COLLECTION_CONFIG.maxPendingSuggestions;
  if (!Number.isInteger(resolved) || resolved < 0) {
    throw new RangeError('maxPendingSuggestions must be a non-negative integer.');
  }
  return resolved;
}

function stableHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function uniqueStrings(values: readonly string[], sort = false): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const compact = value.normalize('NFKC').replace(/\s+/gu, ' ').trim();
    if (!compact || seen.has(compact)) continue;
    seen.add(compact);
    result.push(compact);
  }
  return sort ? result.sort((a, b) => a.localeCompare(b, 'en')) : result;
}

function cloneSuggestion(suggestion: SuggestedCollection): SuggestedCollection {
  return {
    ...suggestion,
    screenshotIds: [...suggestion.screenshotIds],
    keywords: [...suggestion.keywords],
    reasons: [...suggestion.reasons],
  };
}

function canonicalFreshSuggestion(
  suggestion: SuggestedCollection,
  timestamp: string,
): SuggestedCollection | undefined {
  if (suggestion.status !== 'pending') return undefined;
  const proposedName = suggestion.proposedName.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  const normalizedName = normalizeCollectionName(proposedName);
  if (!normalizedName) return undefined;
  const screenshotIds = uniqueStrings(suggestion.screenshotIds, true);
  const confidence = Number.isFinite(suggestion.confidence) ? clamp(suggestion.confidence) : 0;
  return {
    ...suggestion,
    proposedName,
    normalizedName,
    screenshotIds,
    evidenceCount: screenshotIds.length,
    confidence,
    keywords: uniqueStrings(suggestion.keywords),
    reasons: uniqueStrings(suggestion.reasons),
    status: 'pending',
    createdAt: suggestion.createdAt || timestamp,
    updatedAt: timestamp,
  };
}

function suggestionStableKey(suggestion: SuggestedCollection): string {
  return [
    normalizeCollectionName(suggestion.proposedName),
    [...suggestion.screenshotIds].sort((a, b) => a.localeCompare(b, 'en')).join('|'),
    [...suggestion.keywords]
      .flatMap(keyword => normalizedCollectionNameTokens(keyword))
      .sort((a, b) => a.localeCompare(b, 'en'))
      .join('|'),
    suggestion.algorithmVersion,
    suggestion.id,
  ].join('::');
}

function compareSuggestionRank(
  a: Pick<SuggestedCollection, 'confidence' | 'evidenceCount' | 'proposedName' | 'screenshotIds' | 'id'>,
  b: Pick<SuggestedCollection, 'confidence' | 'evidenceCount' | 'proposedName' | 'screenshotIds' | 'id'>,
): number {
  return b.confidence - a.confidence ||
    b.evidenceCount - a.evidenceCount ||
    normalizeCollectionName(a.proposedName).localeCompare(normalizeCollectionName(b.proposedName), 'en') ||
    [...a.screenshotIds].sort().join('|').localeCompare([...b.screenshotIds].sort().join('|'), 'en') ||
    a.id.localeCompare(b.id, 'en');
}

function compareFreshCandidates(a: FreshCandidate, b: FreshCandidate): number {
  return compareSuggestionRank(a.suggestion, b.suggestion) ||
    (a.source === b.source ? 0 : a.source === 'local' ? -1 : 1) ||
    a.stableKey.localeCompare(b.stableKey, 'en');
}

function setSimilarity(a: readonly string[], b: readonly string[]): number {
  if (!a.length || !b.length) return 0;
  const aSet = new Set(a);
  const bSet = new Set(b);
  let intersection = 0;
  for (const value of aSet) if (bSet.has(value)) intersection += 1;
  return intersection / new Set([...aSet, ...bSet]).size;
}

function keywordTokens(suggestion: SuggestedCollection): Set<string> {
  return new Set(suggestion.keywords.flatMap(keyword => normalizedCollectionNameTokens(keyword)));
}

function keywordOverlap(
  a: SuggestedCollection,
  b: SuggestedCollection,
  threshold: number,
): {matches: boolean; score: number} {
  const aTokens = keywordTokens(a);
  const bTokens = keywordTokens(b);
  if (!aTokens.size || !bTokens.size) return {matches: false, score: 0};
  let intersection = 0;
  let sharedToken = '';
  for (const token of aTokens) {
    if (!bTokens.has(token)) continue;
    intersection += 1;
    sharedToken = token;
  }
  if (!intersection) return {matches: false, score: 0};
  const union = new Set([...aTokens, ...bTokens]).size;
  const jaccard = intersection / union;
  const containment = intersection / Math.min(aTokens.size, bTokens.size);
  const score = Math.max(jaccard, containment);

  // Two repeated semantic tokens are substantial when they cover at least
  // half of the smaller proposal. A single token is accepted only when one
  // proposal is specifically about that token, avoiding incidental overlap.
  const multipleMeaningfulTokens = intersection >= 2 && containment >= threshold;
  const focusedSingleToken = intersection === 1 && Math.min(aTokens.size, bTokens.size) === 1 &&
    jaccard >= threshold && /[\p{Script=Hangul}\p{Script=Latin}]/u.test(sharedToken);
  return {matches: multipleMeaningfulTokens || focusedSingleToken, score};
}

function semanticMatch(
  a: SuggestedCollection,
  b: SuggestedCollection,
  thresholds: {
    name: number;
    keyword: number;
    screenshots: number;
  },
): SemanticMatch {
  const nameScore = collectionNameSimilarity(a.proposedName, b.proposedName);
  const keywords = keywordOverlap(a, b, thresholds.keyword);
  const screenshotScore = setSimilarity(a.screenshotIds, b.screenshotIds);
  const nameMatches = nameScore >= thresholds.name;
  const screenshotMatches = screenshotScore >= thresholds.screenshots;
  const textualMatch = nameMatches || keywords.matches;
  const signalCount = Number(nameMatches) + Number(keywords.matches) + Number(screenshotMatches);
  return {
    // Reusing historical wording requires current textual support. Screenshot
    // membership can strengthen a match, but screenshots may be repurposed as
    // their extracted meaning changes and therefore cannot refresh it alone.
    matches: textualMatch,
    textualMatch,
    signalCount,
    combinedScore: nameScore + keywords.score + screenshotScore,
    nameScore,
    keywordScore: keywords.score,
    screenshotScore,
  };
}

function compareActiveMatches(
  a: ActiveMatch,
  b: ActiveMatch,
  history: readonly SuggestedCollection[],
  candidates: readonly FreshCandidate[],
): number {
  return b.semantic.signalCount - a.semantic.signalCount ||
    b.semantic.combinedScore - a.semantic.combinedScore ||
    b.semantic.screenshotScore - a.semantic.screenshotScore ||
    b.semantic.nameScore - a.semantic.nameScore ||
    b.semantic.keywordScore - a.semantic.keywordScore ||
    compareFreshCandidates(candidates[a.candidateIndex], candidates[b.candidateIndex]) ||
    compareSuggestionRank(history[a.historyIndex], history[b.historyIndex]) ||
    a.historyIndex - b.historyIndex;
}

function dedupeFreshCandidates(
  candidates: readonly FreshCandidate[],
  thresholds: {name: number; screenshots: number},
): FreshCandidate[] {
  const ranked = [...candidates].sort(compareFreshCandidates);
  const selected: FreshCandidate[] = [];
  for (const candidate of ranked) {
    const duplicate = selected.some(existing =>
      collectionNameSimilarity(candidate.suggestion.proposedName, existing.suggestion.proposedName) >= thresholds.name ||
      setSimilarity(candidate.suggestion.screenshotIds, existing.suggestion.screenshotIds) >= thresholds.screenshots);
    if (!duplicate) selected.push(candidate);
  }
  return selected;
}

function refreshedPending(
  history: SuggestedCollection,
  fresh: SuggestedCollection,
  timestamp: string,
): SuggestedCollection {
  return {
    ...history,
    description: fresh.description ?? history.description,
    screenshotIds: [...fresh.screenshotIds],
    evidenceCount: fresh.screenshotIds.length,
    confidence: fresh.confidence,
    keywords: [...fresh.keywords],
    reasons: [...fresh.reasons],
    status: 'pending',
    updatedAt: timestamp,
    algorithmVersion: fresh.algorithmVersion,
  };
}

function expiredPending(history: SuggestedCollection, timestamp: string): SuggestedCollection {
  return history.status === 'pending'
    ? {...history, status: 'expired', updatedAt: timestamp}
    : history;
}

function historyFingerprint(suggestion: SuggestedCollection, index: number): string {
  return JSON.stringify({
    index,
    id: suggestion.id,
    name: normalizeCollectionName(suggestion.proposedName),
    screenshots: [...suggestion.screenshotIds].sort(),
    status: suggestion.status,
    createdAt: suggestion.createdAt,
  });
}

function claimUniqueId(
  preferredId: string,
  seed: string,
  usedIds: Set<string>,
  fallbackPrefix = 'suggestion',
): string {
  const compact = preferredId.trim();
  const preferred = compact || `${fallbackPrefix}-${stableHash(seed)}`;
  if (!usedIds.has(preferred)) {
    usedIds.add(preferred);
    return preferred;
  }
  const collisionBase = `${preferred}-${stableHash(seed)}`;
  let candidate = collisionBase;
  let suffix = 2;
  while (usedIds.has(candidate)) {
    candidate = `${collisionBase}-${suffix}`;
    suffix += 1;
  }
  usedIds.add(candidate);
  return candidate;
}

function comparePendingSlots(a: PendingSlot, b: PendingSlot): number {
  return compareSuggestionRank(a.suggestion, b.suggestion) ||
    (a.kind === b.kind ? 0 : a.kind === 'history' ? -1 : 1) ||
    a.stableKey.localeCompare(b.stableKey, 'en');
}

/**
 * Reconcile proposal history with one fresh local/cloud generation pass.
 *
 * Pending history is evidence that must be re-confirmed on every pass: a
 * textually semantic fresh match refreshes it in place and no match expires it.
 * Screenshot overlap strengthens that match but is never sufficient alone. Snoozed
 * and reviewed history is retained. Accepted/renamed themes suppress accidental
 * re-proposals; dismissed/expired themes intentionally do not, because cooldown
 * policy belongs to the engines that produced the fresh lists.
 */
export function reconcileCollectionSuggestions(
  input: CollectionSuggestionReconciliationInput,
  options: CollectionSuggestionReconciliationOptions,
): SuggestedCollection[] {
  const timestamp = fixedTimestamp(options.now);
  const maximumPending = boundedMaximum(options.maxPendingSuggestions);
  const thresholds = {
    name: boundedThreshold(
      options.nameSimilarityThreshold,
      SMART_COLLECTION_CONFIG.nearDuplicateNameSimilarity,
      'nameSimilarityThreshold',
    ),
    keyword: boundedThreshold(
      options.keywordOverlapThreshold,
      DEFAULT_KEYWORD_OVERLAP_THRESHOLD,
      'keywordOverlapThreshold',
    ),
    screenshots: boundedThreshold(
      options.screenshotSetSimilarityThreshold,
      SMART_COLLECTION_CONFIG.candidateMergeSimilarity,
      'screenshotSetSimilarityThreshold',
    ),
  };

  const usedIds = new Set<string>();
  const history = input.history.map((original, index) => {
    const suggestion = cloneSuggestion(original);
    suggestion.id = claimUniqueId(
      suggestion.id,
      `history|${historyFingerprint(suggestion, index)}`,
      usedIds,
      'history-suggestion',
    );
    return suggestion;
  });

  const allFresh: FreshCandidate[] = [];
  for (const [source, suggestions] of [
    ['local', input.localSuggestions ?? []],
    ['cloud', input.cloudSuggestions ?? []],
  ] as const) {
    for (const suggestion of suggestions) {
      const canonical = canonicalFreshSuggestion(suggestion, timestamp);
      if (!canonical) continue;
      allFresh.push({suggestion: canonical, source, stableKey: suggestionStableKey(canonical)});
    }
  }
  const candidates = dedupeFreshCandidates(allFresh, thresholds);

  const activeHistoryIndexes = history
    .map((suggestion, index) => ({suggestion, index}))
    .filter(entry => entry.suggestion.status === 'pending' || entry.suggestion.status === 'snoozed')
    .map(entry => entry.index);
  const possibleMatches: ActiveMatch[] = [];
  for (const historyIndex of activeHistoryIndexes) {
    for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex += 1) {
      const semantic = semanticMatch(history[historyIndex], candidates[candidateIndex].suggestion, thresholds);
      if (semantic.matches) possibleMatches.push({historyIndex, candidateIndex, semantic});
    }
  }
  possibleMatches.sort((a, b) => compareActiveMatches(a, b, history, candidates));

  const matchedHistory = new Map<number, number>();
  const consumedCandidates = new Set<number>();
  for (const match of possibleMatches) {
    if (matchedHistory.has(match.historyIndex) || consumedCandidates.has(match.candidateIndex)) continue;
    matchedHistory.set(match.historyIndex, match.candidateIndex);
    consumedCandidates.add(match.candidateIndex);
  }

  // A second keyword-equivalent candidate must not appear beside an already
  // active proposal merely because the one-to-one refresh chose a stronger
  // local/cloud candidate.
  for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex += 1) {
    if (consumedCandidates.has(candidateIndex)) continue;
    if (activeHistoryIndexes.some(historyIndex =>
      semanticMatch(history[historyIndex], candidates[candidateIndex].suggestion, thresholds).matches)) {
      consumedCandidates.add(candidateIndex);
    }
  }

  for (const [historyIndex, candidateIndex] of matchedHistory) {
    if (history[historyIndex].status !== 'pending') continue;
    history[historyIndex] = refreshedPending(
      history[historyIndex],
      candidates[candidateIndex].suggestion,
      timestamp,
    );
  }
  for (const historyIndex of activeHistoryIndexes) {
    if (history[historyIndex].status === 'pending' && !matchedHistory.has(historyIndex)) {
      history[historyIndex] = expiredPending(history[historyIndex], timestamp);
    }
  }

  // Existing accepted proposals represent collections that should already be
  // filtered upstream, but suppress them defensively. Dismissed and expired
  // proposals are not blockers: if an engine emits them after cooldown, they
  // are allowed to return under a collision-safe new ID.
  const acceptedHistory = history.filter(suggestion =>
    suggestion.status === 'accepted' || suggestion.status === 'renamed');
  for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex += 1) {
    if (consumedCandidates.has(candidateIndex)) continue;
    if (acceptedHistory.some(reviewed =>
      semanticMatch(reviewed, candidates[candidateIndex].suggestion, thresholds).matches)) {
      consumedCandidates.add(candidateIndex);
    }
  }

  const freshPending = candidates
    .map((candidate, index) => ({candidate, index}))
    .filter(entry => !consumedCandidates.has(entry.index));
  const pendingSlots: PendingSlot[] = [
    ...history
      .map((suggestion, index) => ({suggestion, index}))
      .filter(entry => entry.suggestion.status === 'pending')
      .map(entry => ({
        kind: 'history' as const,
        index: entry.index,
        suggestion: entry.suggestion,
        stableKey: suggestionStableKey(entry.suggestion),
      })),
    ...freshPending.map(entry => ({
      kind: 'fresh' as const,
      index: entry.index,
      suggestion: entry.candidate.suggestion,
      stableKey: entry.candidate.stableKey,
    })),
  ].sort(comparePendingSlots);

  const selectedSlots = pendingSlots.slice(0, maximumPending);
  const selectedHistoryIndexes = new Set(
    selectedSlots.filter(slot => slot.kind === 'history').map(slot => slot.index),
  );
  const selectedFreshIndexes = new Set(
    selectedSlots.filter(slot => slot.kind === 'fresh').map(slot => slot.index),
  );
  for (const slot of pendingSlots) {
    if (slot.kind === 'history' && !selectedHistoryIndexes.has(slot.index)) {
      history[slot.index] = expiredPending(history[slot.index], timestamp);
    }
  }

  const newSuggestions = freshPending
    .filter(entry => selectedFreshIndexes.has(entry.index))
    .sort((a, b) => compareFreshCandidates(a.candidate, b.candidate))
    .map(({candidate}) => {
      const suggestion = cloneSuggestion(candidate.suggestion);
      suggestion.id = claimUniqueId(
        suggestion.id,
        `fresh|${timestamp}|${candidate.source}|${candidate.stableKey}`,
        usedIds,
      );
      return suggestion;
    });

  return [...history, ...newSuggestions];
}
