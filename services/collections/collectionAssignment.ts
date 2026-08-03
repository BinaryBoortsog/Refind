import type {Collection, CollectionFeedback} from '@/types';
import {
  areCollectionNamesSimilar,
  isCollectionArchived,
  normalizeCollectionName,
} from './collectionSimilarity';
import {
  extractScreenshotFeatures,
  normalizeFeatureToken,
  tokenizeCollectionText,
  type ExtractedScreenshotFeatures,
  type FeatureToken,
  type SmartCollectionScreenshot,
} from './featureExtractor';

export const COLLECTION_ASSIGNMENT_ALGORITHM_VERSION = 'existing-collection-assignment-v1';

export type CollectionAssignmentRecommendation = {
  collectionId: string;
  confidence: number;
  /** Normalized comparison tokens, ordered by their contribution to the match. */
  overlapKeywords: string[];
  reason: string;
};

export type CollectionAssignmentOptions = {
  /** A deliberately conservative default: uncertain recommendations return null. */
  minimumConfidence?: number;
  /** Reject nearly tied collections rather than choosing one arbitrarily. */
  minimumLead?: number;
  maxOverlapKeywords?: number;
};

export interface CollectionAssignmentService {
  recommend(
    screenshot: SmartCollectionScreenshot,
    screenshots: readonly SmartCollectionScreenshot[],
    collections: readonly Collection[],
    feedback: readonly CollectionFeedback[],
    options?: CollectionAssignmentOptions,
  ): CollectionAssignmentRecommendation | null;
}

type ProfileToken = {
  token: string;
  descriptorWeight: number;
  historyWeight: number;
  documentRatio: number;
};

type Overlap = ProfileToken & {
  display: string;
  queryWeight: number;
  generated: boolean;
  contribution: number;
};

type RankedAssignment = {
  collection: Collection;
  confidence: number;
  feedbackAdjustment: number;
  overlap: Overlap[];
  hasDescriptorEvidence: boolean;
  hasHistoryEvidence: boolean;
};

const DEFAULT_MINIMUM_CONFIDENCE = 0.64;
const DEFAULT_MINIMUM_LEAD = 0.03;
const DEFAULT_MAX_OVERLAP_KEYWORDS = 4;
const MAX_QUERY_SIGNALS = 12;

const NON_SEMANTIC_FIELDS = new Set(['source', 'url', 'date', 'price', 'filename']);
const STRONG_FIELDS = new Set([
  'tag',
  'place',
  'product',
  'event',
  'legacy-category',
]);

function clamp(value: number, minimum = 0, maximum = 1): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function roundConfidence(value: number): number {
  return Math.round(clamp(value) * 1000) / 1000;
}

function isActiveCollection(collection: Collection): boolean {
  return !isCollectionArchived(collection);
}

function isSemanticSignal(signal: FeatureToken): boolean {
  return signal.fields.some(field => !NON_SEMANTIC_FIELDS.has(field));
}

function querySignals(features: ExtractedScreenshotFeatures): FeatureToken[] {
  return features.tokens
    .filter(signal => isSemanticSignal(signal) && signal.weight >= 0.38)
    .slice(0, MAX_QUERY_SIGNALS);
}

function addDescriptorTokens(
  profile: Map<string, ProfileToken>,
  value: string | undefined,
  weight: number,
): void {
  if (!value) return;
  for (const tokenized of tokenizeCollectionText(value)) {
    const token = normalizeFeatureToken(tokenized.token);
    if (!token) continue;
    const tokenWeight = weight * (tokenized.generated ? 0.55 : 1);
    const current = profile.get(token) ?? {
      token,
      descriptorWeight: 0,
      historyWeight: 0,
      documentRatio: 0,
    };
    current.descriptorWeight = Math.max(current.descriptorWeight, tokenWeight);
    profile.set(token, current);
  }
}

function buildCollectionProfile(
  collection: Collection,
  assignedFeatures: readonly ExtractedScreenshotFeatures[],
): Map<string, ProfileToken> {
  const profile = new Map<string, ProfileToken>();
  addDescriptorTokens(profile, collection.name, 0.96);
  addDescriptorTokens(
    profile,
    collection.normalizedName || normalizeCollectionName(collection.name),
    0.92,
  );
  for (const keyword of collection.keywords ?? []) addDescriptorTokens(profile, keyword, 1);
  for (const alias of collection.aliases ?? []) addDescriptorTokens(profile, alias, 0.86);

  const documentCounts = new Map<string, {count: number; maximumWeight: number}>();
  for (const features of assignedFeatures) {
    const seenInDocument = new Set<string>();
    for (const signal of querySignals(features)) {
      const current = documentCounts.get(signal.token) ?? {count: 0, maximumWeight: 0};
      if (!seenInDocument.has(signal.token)) {
        current.count += 1;
        seenInDocument.add(signal.token);
      }
      current.maximumWeight = Math.max(
        current.maximumWeight,
        signal.weight * (signal.generated ? 0.55 : 1),
      );
      documentCounts.set(signal.token, current);
    }
  }

  for (const [token, stat] of documentCounts) {
    const documentRatio = stat.count / Math.max(1, assignedFeatures.length);
    // Repeated metadata is stronger than a word seen in only one old screenshot.
    const repetitionWeight = 0.48 + (documentRatio * 0.52);
    const current = profile.get(token) ?? {
      token,
      descriptorWeight: 0,
      historyWeight: 0,
      documentRatio: 0,
    };
    current.historyWeight = Math.max(current.historyWeight, stat.maximumWeight * repetitionWeight);
    current.documentRatio = Math.max(current.documentRatio, documentRatio);
    profile.set(token, current);
  }

  return profile;
}

function buildOverlap(
  signals: readonly FeatureToken[],
  profile: ReadonlyMap<string, ProfileToken>,
): Overlap[] {
  const overlap: Overlap[] = [];
  for (const signal of signals) {
    const match = profile.get(signal.token);
    if (!match) continue;
    const queryWeight = signal.weight * (signal.generated ? 0.55 : 1);
    const profileWeight = Math.max(match.descriptorWeight, match.historyWeight);
    overlap.push({
      ...match,
      display: signal.display,
      queryWeight,
      generated: signal.generated,
      contribution: queryWeight * profileWeight,
    });
  }
  return overlap.sort((a, b) =>
    Number(a.generated) - Number(b.generated) ||
    b.contribution - a.contribution ||
    a.token.localeCompare(b.token, 'en'),
  );
}

function hasEnoughEvidence(overlap: readonly Overlap[], signals: readonly FeatureToken[]): boolean {
  const fullMatches = overlap.filter(match => !match.generated);
  if (fullMatches.length >= 2) return true;
  if (fullMatches.length !== 1) return false;

  const onlyMatch = fullMatches[0];
  const querySignal = signals.find(signal => signal.token === onlyMatch.token);
  const isStrongUserOrEntitySignal = querySignal?.fields.some(field => STRONG_FIELDS.has(field)) ?? false;
  const isDescriptorAndRepeatedHistory = onlyMatch.descriptorWeight >= 0.85 && onlyMatch.documentRatio >= 0.66;
  return isStrongUserOrEntitySignal && isDescriptorAndRepeatedHistory;
}

function collectionDescriptorTokenCount(profile: ReadonlyMap<string, ProfileToken>): number {
  return Array.from(profile.values()).filter(token => token.descriptorWeight > 0 && !/^\d+$/u.test(token.token)).length;
}

function scoreBaseAssignment(
  collection: Collection,
  signals: readonly FeatureToken[],
  profile: ReadonlyMap<string, ProfileToken>,
  overlap: readonly Overlap[],
): number {
  const totalQueryWeight = signals.reduce(
    (sum, signal) => sum + (signal.weight * (signal.generated ? 0.55 : 1)),
    0,
  );
  const queryCoverage = totalQueryWeight
    ? overlap.reduce((sum, match) => sum + match.contribution, 0) / totalQueryWeight
    : 0;
  const descriptorTokens = collectionDescriptorTokenCount(profile);
  const descriptorCoverage = descriptorTokens
    ? overlap.reduce((sum, match) => sum + (match.descriptorWeight > 0 ? match.queryWeight : 0), 0) /
      Math.max(1, Math.min(totalQueryWeight, descriptorTokens))
    : 0;
  const historyCoverage = totalQueryWeight
    ? overlap.reduce((sum, match) => sum + (match.queryWeight * match.historyWeight), 0) / totalQueryWeight
    : 0;
  const historicalMatches = overlap.filter(match => match.historyWeight > 0 && !match.generated);
  const repetition = historicalMatches.length
    ? historicalMatches.reduce((sum, match) => sum + match.documentRatio, 0) / historicalMatches.length
    : 0;
  const evidenceBreadth = clamp(overlap.filter(match => !match.generated).length / 3);
  const acceptedCollectionBoost = collection.source === 'learned' || collection.acceptedAt ? 0.025 : 0;

  // Reserve headroom for organization feedback. Without it, a very strong
  // metadata match could saturate at 1.0 and make a user correction unable to
  // distinguish two otherwise similar collections.
  return clamp(
    0.16 +
    (queryCoverage * 0.30) +
    (clamp(descriptorCoverage) * 0.24) +
    (historyCoverage * 0.18) +
    (repetition * 0.07) +
    (evidenceBreadth * 0.05) +
    acceptedCollectionBoost,
    0,
    0.90,
  );
}

function tokensFromFeedback(
  item: CollectionFeedback,
  featureByScreenshotId: ReadonlyMap<string, ExtractedScreenshotFeatures>,
): Set<string> {
  const result = new Set<string>();
  const addText = (value: string | undefined) => {
    if (!value) return;
    for (const token of tokenizeCollectionText(value)) {
      if (!token.generated) result.add(token.token);
    }
  };
  for (const keyword of item.evidenceKeywords ?? []) addText(keyword);
  addText(item.proposedName);
  addText(item.finalCollectionName);
  for (const screenshotId of item.screenshotIds) {
    for (const signal of featureByScreenshotId.get(screenshotId)?.tokens ?? []) {
      if (isSemanticSignal(signal) && !signal.generated) result.add(signal.token);
    }
  }
  return result;
}

function feedbackRelevance(queryTokens: ReadonlySet<string>, evidenceTokens: ReadonlySet<string>): number {
  if (!queryTokens.size || !evidenceTokens.size) return 0;
  let intersection = 0;
  for (const token of queryTokens) if (evidenceTokens.has(token)) intersection += 1;
  if (!intersection) return 0;
  return intersection / Math.min(queryTokens.size, evidenceTokens.size);
}

function feedbackAdjustmentForCollection(
  collection: Collection,
  signals: readonly FeatureToken[],
  feedback: readonly CollectionFeedback[],
  featureByScreenshotId: ReadonlyMap<string, ExtractedScreenshotFeatures>,
): number {
  const queryTokens = new Set(signals.filter(signal => !signal.generated).map(signal => signal.token));
  let adjustment = 0;
  for (const item of feedback) {
    const relevance = feedbackRelevance(queryTokens, tokensFromFeedback(item, featureByScreenshotId));
    if (relevance < 0.25) continue;
    const isSelectedCollection = item.selectedCollectionId === collection.id;
    const names = [collection.name, collection.normalizedName, ...(collection.aliases ?? [])].filter(Boolean);
    const matchesRejectedProposal = Boolean(
      item.proposedName && names.some(name => areCollectionNamesSimilar(item.proposedName!, name)),
    );

    if (isSelectedCollection) {
      if (item.decision === 'changed') adjustment += 0.15 * relevance;
      if (item.decision === 'accepted' || item.decision === 'renamed') adjustment += 0.09 * relevance;
      if (item.decision === 'removed') adjustment -= 0.15 * relevance;
    } else if (item.decision === 'changed' && matchesRejectedProposal) {
      adjustment -= 0.15 * relevance;
    } else if (item.decision === 'accepted' && !item.selectedCollectionId && matchesRejectedProposal) {
      adjustment += 0.05 * relevance;
    }
  }
  return Math.max(-0.24, Math.min(0.24, adjustment));
}

function formatKeywordList(overlap: readonly Overlap[], maximum: number): string {
  const values = Array.from(new Set(overlap
    .filter(match => !match.generated)
    .slice(0, maximum)
    .map(match => match.display.trim())
    .filter(Boolean)));
  if (values.length <= 1) return values[0] ?? 'matching details';
  if (values.length === 2) return `${values[0]} and ${values[1]}`;
  return `${values.slice(0, -1).join(', ')}, and ${values[values.length - 1]}`;
}

function assignmentReason(item: RankedAssignment, maximumKeywords: number): string {
  const keywords = formatKeywordList(item.overlap, maximumKeywords);
  let evidenceSource = 'its name and keywords';
  if (item.hasDescriptorEvidence && item.hasHistoryEvidence) {
    evidenceSource = 'its name and screenshots already organized there';
  } else if (item.hasHistoryEvidence) {
    evidenceSource = 'screenshots already organized there';
  }
  const feedbackReason = item.feedbackAdjustment >= 0.04
    ? ' Your earlier organization choices also support this match.'
    : '';
  return `Matches “${item.collection.name}” through ${keywords} from ${evidenceSource}.${feedbackReason}`;
}

type PreparedCollectionProfile = {
  collection: Collection;
  profile: Map<string, ProfileToken>;
};

function prepareAssignmentInputs(
  screenshots: readonly SmartCollectionScreenshot[],
  collections: readonly Collection[],
) {
  const featuresById = new Map<string, ExtractedScreenshotFeatures>();
  const assignedByCollectionId = new Map<string, ExtractedScreenshotFeatures[]>();
  for (const screenshot of screenshots) {
    if (!screenshot.id || featuresById.has(screenshot.id)) continue;
    const features = extractScreenshotFeatures(screenshot);
    featuresById.set(screenshot.id, features);
    if (!screenshot.collectionId) continue;
    const assigned = assignedByCollectionId.get(screenshot.collectionId) || [];
    assigned.push(features);
    assignedByCollectionId.set(screenshot.collectionId, assigned);
  }
  const profiles: PreparedCollectionProfile[] = [...collections]
    .filter(isActiveCollection)
    .sort((a, b) => a.id.localeCompare(b.id, 'en'))
    .map(collection => ({
      collection,
      profile: buildCollectionProfile(collection, assignedByCollectionId.get(collection.id) || []),
    }));
  return {featuresById, profiles};
}

function recommendFromPreparedInputs(
  screenshot: SmartCollectionScreenshot,
  prepared: ReturnType<typeof prepareAssignmentInputs>,
  feedback: readonly CollectionFeedback[],
  options: CollectionAssignmentOptions,
): CollectionAssignmentRecommendation | null {
  if (screenshot.collectionId) return null;
  const minimumConfidence = options.minimumConfidence ?? DEFAULT_MINIMUM_CONFIDENCE;
  const minimumLead = options.minimumLead ?? DEFAULT_MINIMUM_LEAD;
  const maximumKeywords = Math.max(1, options.maxOverlapKeywords ?? DEFAULT_MAX_OVERLAP_KEYWORDS);
  const candidateFeatures = prepared.featuresById.get(screenshot.id) || extractScreenshotFeatures(screenshot);
  const signals = querySignals(candidateFeatures);
  if (!signals.length) return null;

  const ranked: RankedAssignment[] = [];
  for (const {collection, profile} of prepared.profiles) {
    const overlap = buildOverlap(signals, profile);
    if (!hasEnoughEvidence(overlap, signals)) continue;
    const feedbackAdjustment = feedbackAdjustmentForCollection(
      collection,
      signals,
      feedback,
      prepared.featuresById,
    );
    const confidence = roundConfidence(
      scoreBaseAssignment(collection, signals, profile, overlap) + feedbackAdjustment,
    );
    if (confidence < minimumConfidence) continue;
    ranked.push({
      collection,
      confidence,
      feedbackAdjustment,
      overlap,
      hasDescriptorEvidence: overlap.some(match => match.descriptorWeight > 0),
      hasHistoryEvidence: overlap.some(match => match.historyWeight > 0),
    });
  }

  ranked.sort((a, b) =>
    b.confidence - a.confidence ||
    b.overlap.length - a.overlap.length ||
    a.collection.id.localeCompare(b.collection.id, 'en'),
  );
  const best = ranked[0];
  if (!best) return null;
  const runnerUp = ranked[1];
  if (runnerUp && (best.confidence - runnerUp.confidence) < minimumLead) return null;
  return {
    collectionId: best.collection.id,
    confidence: best.confidence,
    overlapKeywords: best.overlap
      .filter(match => !match.generated)
      .slice(0, maximumKeywords)
      .map(match => match.token),
    reason: assignmentReason(best, maximumKeywords),
  };
}

export class DeterministicCollectionAssignmentService implements CollectionAssignmentService {
  recommend(
    screenshot: SmartCollectionScreenshot,
    screenshots: readonly SmartCollectionScreenshot[],
    collections: readonly Collection[],
    feedback: readonly CollectionFeedback[],
    options: CollectionAssignmentOptions = {},
  ): CollectionAssignmentRecommendation | null {
    const library = screenshots.some(item => item.id === screenshot.id)
      ? screenshots
      : [...screenshots, screenshot];
    return recommendFromPreparedInputs(
      screenshot,
      prepareAssignmentInputs(library, collections),
      feedback,
      options,
    );
  }
}

export const collectionAssignmentService: CollectionAssignmentService =
  new DeterministicCollectionAssignmentService();

export function recommendExistingCollection(
  screenshot: SmartCollectionScreenshot,
  screenshots: readonly SmartCollectionScreenshot[],
  collections: readonly Collection[],
  feedback: readonly CollectionFeedback[],
  options?: CollectionAssignmentOptions,
): CollectionAssignmentRecommendation | null {
  return collectionAssignmentService.recommend(
    screenshot,
    screenshots,
    collections,
    feedback,
    options,
  );
}

export async function recommendExistingCollections(
  screenshots: readonly SmartCollectionScreenshot[],
  collections: readonly Collection[],
  feedback: readonly CollectionFeedback[],
  options: CollectionAssignmentOptions & {batchSize?: number} = {},
): Promise<Map<string, CollectionAssignmentRecommendation>> {
  const prepared = prepareAssignmentInputs(screenshots, collections);
  const recommendations = new Map<string, CollectionAssignmentRecommendation>();
  const batchSize = Math.max(1, options.batchSize ?? 20);
  for (let index = 0; index < screenshots.length; index += 1) {
    const screenshot = screenshots[index];
    if (!screenshot.collectionId && screenshot.status !== 'archived') {
      const recommendation = recommendFromPreparedInputs(screenshot, prepared, feedback, options);
      if (recommendation) recommendations.set(screenshot.id, recommendation);
    }
    if (index > 0 && index % batchSize === 0) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
  }
  return recommendations;
}
