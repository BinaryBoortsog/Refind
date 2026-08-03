import type {Collection, CollectionFeedback, SuggestedCollection} from '@/types';
import {
  resolveSmartCollectionConfig,
  type SmartCollectionConfig,
  type SmartCollectionSensitivity,
} from './config';
import {
  generateCollectionName,
  preferredRenamedCollectionName,
  type RankedCollectionKeyword,
} from './collectionNameGenerator';
import {
  areCollectionNamesSimilar,
  normalizeCollectionName,
  tokenSetSimilarity,
} from './collectionSimilarity';
import {
  extractScreenshotFeatureBatch,
  type ExtractedScreenshotFeatures,
  type FeatureToken,
  type SmartCollectionScreenshot,
} from './featureExtractor';
import {isCollectionSuggestionInDismissalCooldown} from './collectionFeedback';

export type SmartCollectionOptions = {
  sensitivity?: SmartCollectionSensitivity;
  config?: Partial<SmartCollectionConfig>;
  /** Supplying a fixed value is useful for deterministic tests and background jobs. */
  now?: Date | string;
  pendingSuggestions?: readonly SuggestedCollection[];
  includeArchivedScreenshots?: boolean;
};

export interface SmartCollectionEngine {
  generateSuggestions(
    screenshots: readonly SmartCollectionScreenshot[],
    collections: readonly Collection[],
    feedback: readonly CollectionFeedback[],
    options?: SmartCollectionOptions,
  ): Promise<SuggestedCollection[]>;
}

type TokenDocumentStat = {
  token: string;
  documentIds: string[];
  signals: FeatureToken[];
};

type Candidate = {
  seed: string;
  screenshotIds: string[];
  confidence: number;
  keywords: RankedCollectionKeyword[];
  proposedName: string;
};

const NON_SEMANTIC_FIELDS = new Set(['source', 'url', 'date', 'price', 'filename']);
const MAX_COHESION_PAIRS = 240;

function clamp(value: number, minimum = 0, maximum = 1): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function roundConfidence(value: number): number {
  return Math.round(clamp(value) * 1000) / 1000;
}

function resolveNow(value?: Date | string): Date {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return new Date(value.getTime());
  if (typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

function uniqueScreenshots(screenshots: readonly SmartCollectionScreenshot[]): SmartCollectionScreenshot[] {
  const byId = new Map<string, SmartCollectionScreenshot>();
  for (const screenshot of screenshots) {
    if (!screenshot.id || byId.has(screenshot.id)) continue;
    byId.set(screenshot.id, screenshot);
  }
  return Array.from(byId.values()).sort((a, b) => a.id.localeCompare(b.id, 'en'));
}

function tokenHasSemanticEvidence(signal: FeatureToken): boolean {
  return signal.fields.some(field => !NON_SEMANTIC_FIELDS.has(field));
}

function isSeedEligible(stat: TokenDocumentStat, total: number, config: SmartCollectionConfig): boolean {
  if (stat.documentIds.length < config.minimumEvidenceCount) return false;
  if ((stat.documentIds.length / total) > config.maximumSeedDocumentRatio) return false;
  if (!/[\p{Script=Hangul}\p{Script=Latin}]/u.test(stat.token)) return false;
  const semanticSignals = stat.signals.filter(tokenHasSemanticEvidence);
  if (!semanticSignals.length) return false;
  return Math.max(...semanticSignals.map(signal => signal.weight)) >= 0.42;
}

function buildDocumentStats(features: readonly ExtractedScreenshotFeatures[]): Map<string, TokenDocumentStat> {
  const stats = new Map<string, TokenDocumentStat>();
  for (const feature of features) {
    for (const signal of feature.tokens) {
      const current = stats.get(signal.token) ?? {token: signal.token, documentIds: [], signals: []};
      current.documentIds.push(feature.screenshotId);
      current.signals.push(signal);
      stats.set(signal.token, current);
    }
  }
  for (const stat of stats.values()) stat.documentIds.sort((a, b) => a.localeCompare(b, 'en'));
  return stats;
}

function meaningfulSignals(feature: ExtractedScreenshotFeatures): FeatureToken[] {
  return feature.tokens.filter(signal => tokenHasSemanticEvidence(signal) && signal.weight >= 0.40);
}

function weightedFeatureSimilarity(a: ExtractedScreenshotFeatures, b: ExtractedScreenshotFeatures): number {
  const aSignals = meaningfulSignals(a);
  const bSignals = meaningfulSignals(b);
  if (!aSignals.length || !bSignals.length) return 0;
  const aMap = new Map(aSignals.map(signal => [signal.token, signal.weight]));
  const bMap = new Map(bSignals.map(signal => [signal.token, signal.weight]));
  const tokens = new Set([...aMap.keys(), ...bMap.keys()]);
  let intersection = 0;
  let union = 0;
  for (const token of tokens) {
    const aWeight = aMap.get(token) ?? 0;
    const bWeight = bMap.get(token) ?? 0;
    intersection += Math.min(aWeight, bWeight);
    union += Math.max(aWeight, bWeight);
  }
  return union ? intersection / union : 0;
}

function averagePairwiseSimilarity(features: readonly ExtractedScreenshotFeatures[]): number {
  if (features.length < 2) return 0;
  let total = 0;
  let pairs = 0;
  outer: for (let first = 0; first < features.length; first += 1) {
    for (let second = first + 1; second < features.length; second += 1) {
      total += weightedFeatureSimilarity(features[first], features[second]);
      pairs += 1;
      if (pairs >= MAX_COHESION_PAIRS) break outer;
    }
  }
  return pairs ? total / pairs : 0;
}

function displayForToken(signals: readonly FeatureToken[], token: string): string {
  const candidates = signals
    .filter(signal => signal.token === token && !signal.generated)
    .sort((a, b) => b.weight - a.weight || a.display.localeCompare(b.display, 'en'));
  return candidates[0]?.display ?? signals.find(signal => signal.token === token)?.display ?? token;
}

function rankCandidateKeywords(
  candidateFeatures: readonly ExtractedScreenshotFeatures[],
  allStats: ReadonlyMap<string, TokenDocumentStat>,
  totalScreenshots: number,
  seed: string,
  maxKeywords: number,
): RankedCollectionKeyword[] {
  const groupStats = buildDocumentStats(candidateFeatures);
  const minimumGroupFrequency = Math.max(2, Math.ceil(candidateFeatures.length * 0.45));
  const ranked: RankedCollectionKeyword[] = [];

  for (const [token, stat] of groupStats) {
    if (token !== seed && stat.documentIds.length < minimumGroupFrequency) continue;
    const semanticSignals = stat.signals.filter(tokenHasSemanticEvidence);
    if (!semanticSignals.length) continue;
    const averageWeight = semanticSignals.reduce((sum, signal) => sum + signal.weight, 0) / semanticSignals.length;
    const repetition = stat.documentIds.length / candidateFeatures.length;
    const globalFrequency = allStats.get(token)?.documentIds.length ?? stat.documentIds.length;
    const inverseFrequency = Math.log((totalScreenshots + 1) / (globalFrequency + 1)) + 1;
    const fieldSet = new Set(semanticSignals.flatMap(signal => signal.fields));
    ranked.push({
      token,
      display: displayForToken(stat.signals, token),
      score: repetition * averageWeight * inverseFrequency,
      fields: Array.from(fieldSet).sort(),
      generated: semanticSignals.every(signal => signal.generated),
    });
  }

  return ranked
    .sort((a, b) => b.score - a.score || a.token.localeCompare(b.token, 'en'))
    .slice(0, Math.max(maxKeywords, 8));
}

function candidateConfidence(
  seedStat: TokenDocumentStat,
  candidateFeatures: readonly ExtractedScreenshotFeatures[],
  keywords: readonly RankedCollectionKeyword[],
  totalScreenshots: number,
  config: SmartCollectionConfig,
): number {
  const semanticSeedSignals = seedStat.signals.filter(tokenHasSemanticEvidence);
  const semanticStrength = clamp(
    semanticSeedSignals.reduce((sum, signal) => sum + signal.weight, 0) /
      Math.max(1, semanticSeedSignals.length),
  );
  const cohesion = averagePairwiseSimilarity(candidateFeatures);
  const repeatedContext = clamp(keywords.filter(keyword => !keyword.generated).length / 2);
  const evidenceStrength = clamp(candidateFeatures.length / (config.minimumEvidenceCount + 2));
  const specificity = clamp(1 - (candidateFeatures.length / totalScreenshots));

  // The seed appears in every candidate by construction. Its source strength
  // distinguishes repeated tags/entities/titles from incidental OCR text.
  return roundConfidence(
    (semanticStrength * 0.34) +
    0.26 +
    (cohesion * 0.10) +
    (repeatedContext * 0.12) +
    (evidenceStrength * 0.10) +
    (specificity * 0.08),
  );
}

function candidateSetSimilarity(a: readonly string[], b: readonly string[]): number {
  if (!a.length || !b.length) return 0;
  const aSet = new Set(a);
  const bSet = new Set(b);
  let intersection = 0;
  for (const id of aSet) if (bSet.has(id)) intersection += 1;
  return intersection / new Set([...aSet, ...bSet]).size;
}

function collectionDuplicatesCandidate(
  candidate: Candidate,
  collection: Collection,
  threshold: number,
): boolean {
  const names = [collection.name, collection.normalizedName, ...(collection.aliases ?? [])].filter(Boolean);
  if (names.some(name => areCollectionNamesSimilar(candidate.proposedName, name, threshold))) return true;
  if (!collection.keywords?.length) return false;
  const candidateKeywords = candidate.keywords.map(keyword => keyword.token);
  return tokenSetSimilarity(candidateKeywords, collection.keywords) >= 0.60;
}

function pendingSuggestionDuplicatesCandidate(
  candidate: Candidate,
  pending: SuggestedCollection,
  threshold: number,
): boolean {
  if (!['pending', 'snoozed'].includes(pending.status)) return false;
  if (areCollectionNamesSimilar(candidate.proposedName, pending.proposedName, threshold)) return true;
  return tokenSetSimilarity(candidate.keywords.map(keyword => keyword.token), pending.keywords) >= 0.66;
}

function stableHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function formatKeywordList(keywords: readonly RankedCollectionKeyword[]): string {
  const displays = Array.from(new Set(keywords.slice(0, 3).map(keyword => keyword.display.trim()).filter(Boolean)));
  if (displays.length <= 1) return displays[0] ?? 'a repeated theme';
  if (displays.length === 2) return `${displays[0]} and ${displays[1]}`;
  return `${displays[0]}, ${displays[1]}, and ${displays[2]}`;
}

function candidateToSuggestion(
  candidate: Candidate,
  timestamp: string,
  algorithmVersion: string,
  maxKeywords: number,
): SuggestedCollection {
  const normalizedName = normalizeCollectionName(candidate.proposedName);
  const idInput = `${algorithmVersion}|${normalizedName}|${candidate.screenshotIds.join('|')}`;
  const importantKeywords = candidate.keywords.slice(0, maxKeywords);
  return {
    id: `suggestion-${stableHash(idInput)}`,
    proposedName: candidate.proposedName,
    normalizedName,
    screenshotIds: [...candidate.screenshotIds],
    evidenceCount: candidate.screenshotIds.length,
    confidence: candidate.confidence,
    keywords: importantKeywords.map(keyword => keyword.token),
    reasons: [
      `${candidate.screenshotIds.length} screenshots repeatedly mention ${formatKeywordList(importantKeywords)}.`,
    ],
    status: 'pending',
    createdAt: timestamp,
    updatedAt: timestamp,
    algorithmVersion,
  };
}

export class DeterministicSmartCollectionEngine implements SmartCollectionEngine {
  async generateSuggestions(
    screenshots: readonly SmartCollectionScreenshot[],
    collections: readonly Collection[],
    feedback: readonly CollectionFeedback[],
    options: SmartCollectionOptions = {},
  ): Promise<SuggestedCollection[]> {
    const config = resolveSmartCollectionConfig(options.sensitivity, options.config);
    const library = uniqueScreenshots(screenshots).filter(
      screenshot => options.includeArchivedScreenshots || screenshot.status !== 'archived',
    );
    if (library.length < config.minimumScreenshotsForSuggestions) return [];

    // Proposals are actionable only for screenshots that do not already have
    // a primary collection. Existing assignments instead train the separate
    // existing-collection matcher; a stale proposal must never overwrite one.
    const candidatesForLibrary = library.filter(screenshot => !screenshot.collectionId);
    if (candidatesForLibrary.length < config.minimumEvidenceCount) return [];

    const now = resolveNow(options.now);
    const timestamp = now.toISOString();
    const features = extractScreenshotFeatureBatch(candidatesForLibrary);
    const featuresById = new Map(features.map(feature => [feature.screenshotId, feature]));
    const allStats = buildDocumentStats(features);
    const confidenceThreshold = library.length < config.normalSuggestionThreshold
      ? config.coldStartMinimumConfidence
      : config.minimumConfidence;
    const candidates: Candidate[] = [];

    const seedStats = Array.from(allStats.values()).sort((a, b) => a.token.localeCompare(b.token, 'en'));
    for (let seedIndex = 0; seedIndex < seedStats.length; seedIndex += 1) {
      if (seedIndex > 0 && seedIndex % 24 === 0) {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      }
      const seedStat = seedStats[seedIndex];
      if (!isSeedEligible(seedStat, candidatesForLibrary.length, config)) continue;
      const candidateFeatures = seedStat.documentIds
        .map(id => featuresById.get(id))
        .filter((feature): feature is ExtractedScreenshotFeatures => Boolean(feature));
      const keywords = rankCandidateKeywords(
        candidateFeatures,
        allStats,
        library.length,
        seedStat.token,
        config.maxKeywords,
      );
      const confidence = candidateConfidence(
        seedStat,
        candidateFeatures,
        keywords,
        library.length,
        config,
      );
      if (confidence < confidenceThreshold) continue;

      const generatedName = generateCollectionName(keywords);
      if (!generatedName) continue;
      const preferredName = preferredRenamedCollectionName(generatedName, keywords, feedback);
      const proposedName = preferredName ?? generatedName;
      if (!normalizeCollectionName(proposedName)) continue;
      candidates.push({
        seed: seedStat.token,
        screenshotIds: [...seedStat.documentIds],
        confidence,
        keywords,
        proposedName,
      });
    }

    const ranked = candidates.sort((a, b) =>
      b.confidence - a.confidence ||
      b.screenshotIds.length - a.screenshotIds.length ||
      normalizeCollectionName(a.proposedName).localeCompare(normalizeCollectionName(b.proposedName), 'en') ||
      a.screenshotIds.join('|').localeCompare(b.screenshotIds.join('|'), 'en'),
    );
    const selected: Candidate[] = [];
    for (const candidate of ranked) {
      if (collections.some(collection => collectionDuplicatesCandidate(
        candidate,
        collection,
        config.nearDuplicateNameSimilarity,
      ))) continue;
      if ((options.pendingSuggestions ?? []).some(pending => pendingSuggestionDuplicatesCandidate(
        candidate,
        pending,
        config.nearDuplicateNameSimilarity,
      ))) continue;
      if (isCollectionSuggestionInDismissalCooldown({
        proposedName: candidate.proposedName,
        keywords: candidate.keywords.map(keyword => keyword.token),
      }, feedback, [], now, {
        cooldownDays: config.dismissalCooldownDays,
        nameSimilarityThreshold: config.nearDuplicateNameSimilarity,
      })) continue;
      if (selected.some(other =>
        candidateSetSimilarity(candidate.screenshotIds, other.screenshotIds) >= config.candidateMergeSimilarity ||
        areCollectionNamesSimilar(candidate.proposedName, other.proposedName, config.nearDuplicateNameSimilarity)
      )) continue;
      selected.push(candidate);
      if (selected.length >= config.maxPendingSuggestions) break;
    }

    return selected.map(candidate => candidateToSuggestion(
      candidate,
      timestamp,
      config.algorithmVersion,
      config.maxKeywords,
    ));
  }
}

export const smartCollectionEngine: SmartCollectionEngine = new DeterministicSmartCollectionEngine();

export function generateSmartCollectionSuggestions(
  screenshots: readonly SmartCollectionScreenshot[],
  collections: readonly Collection[],
  feedback: readonly CollectionFeedback[],
  options?: SmartCollectionOptions,
): Promise<SuggestedCollection[]> {
  return smartCollectionEngine.generateSuggestions(screenshots, collections, feedback, options);
}
