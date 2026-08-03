export type SmartCollectionSensitivity = 'conservative' | 'balanced' | 'more';

export type SmartCollectionConfig = {
  algorithmVersion: string;
  minimumScreenshotsForSuggestions: number;
  minimumEvidenceCount: number;
  normalSuggestionThreshold: number;
  minimumConfidence: number;
  coldStartMinimumConfidence: number;
  dismissalCooldownDays: number;
  maxPendingSuggestions: number;
  maxKeywords: number;
  maximumSeedDocumentRatio: number;
  nearDuplicateNameSimilarity: number;
  candidateMergeSimilarity: number;
};

/**
 * Versioned, intentionally conservative MVP heuristics. Keeping these values in
 * one place makes later tuning possible without scattering product policy
 * through the engine or UI.
 */
export const SMART_COLLECTION_CONFIG: Readonly<SmartCollectionConfig> = {
  algorithmVersion: 'local-smart-collections-v1',
  minimumScreenshotsForSuggestions: 10,
  minimumEvidenceCount: 3,
  normalSuggestionThreshold: 20,
  minimumConfidence: 0.68,
  coldStartMinimumConfidence: 0.76,
  dismissalCooldownDays: 30,
  maxPendingSuggestions: 5,
  maxKeywords: 5,
  // A useful theme may cover a user's entire early library (for example, all
  // 12 screenshots are for one trip). Generic terms are filtered by the
  // extractor/name generator, so do not reject a seed solely for being common.
  maximumSeedDocumentRatio: 1,
  nearDuplicateNameSimilarity: 0.72,
  candidateMergeSimilarity: 0.76,
};

const SENSITIVITY_OVERRIDES: Record<SmartCollectionSensitivity, Partial<SmartCollectionConfig>> = {
  conservative: {},
  balanced: {
    minimumConfidence: 0.65,
    coldStartMinimumConfidence: 0.73,
  },
  more: {
    minimumConfidence: 0.61,
    coldStartMinimumConfidence: 0.70,
    maxPendingSuggestions: 7,
  },
};

export function resolveSmartCollectionConfig(
  sensitivity: SmartCollectionSensitivity = 'conservative',
  overrides?: Partial<SmartCollectionConfig>,
): SmartCollectionConfig {
  return {
    ...SMART_COLLECTION_CONFIG,
    ...SENSITIVITY_OVERRIDES[sensitivity],
    ...overrides,
  };
}
