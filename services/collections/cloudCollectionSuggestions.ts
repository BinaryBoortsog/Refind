import {areCollectionNamesSimilar, normalizeCollectionName} from '@/services/collections/collectionSimilarity';
import {tokenizeCollectionText} from '@/services/collections/featureExtractor';
import type {Collection, ScreenshotItem, SuggestedCollection} from '@/types';

const endpoint = process.env.EXPO_PUBLIC_COLLECTION_SUGGESTIONS_ENDPOINT
  || (process.env.EXPO_PUBLIC_SUPABASE_URL
    ? `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/suggest-collections`
    : undefined);

export const cloudCollectionSuggestionsConfigured = Boolean(endpoint);
export const CLOUD_COLLECTION_ALGORITHM_VERSION = 'cloud-smart-collections-v1';

const REQUEST_TIMEOUT_MS = 20_000;
const MAX_SCREENSHOTS = 120;
const MAX_COLLECTION_NAMES = 100;
const MAX_TAGS = 12;
const MAX_TITLE_LENGTH = 160;
const MAX_TEXT_SNIPPET_LENGTH = 600;
const MAX_TAG_LENGTH = 48;
const MAX_ENTITY_LENGTH = 120;

export type CloudCollectionEntityMetadata = {
  place?: string;
  product?: string;
  event?: string;
  date?: string;
  price?: string;
};

export type CloudCollectionScreenshotMetadata = {
  id: string;
  title?: string;
  textSnippet?: string;
  tags: string[];
  entities?: CloudCollectionEntityMetadata;
};

export type CloudCollectionRequestPayload = {
  metadataVersion: '1';
  minimumEvidenceCount: number;
  screenshots: CloudCollectionScreenshotMetadata[];
  existingCollectionNames: string[];
};

type WireSuggestion = {
  name: string;
  screenshotIds: string[];
  keywords: string[];
  reason: string;
  confidence: number;
};

export type CloudCollectionSuggestionErrorCode =
  | 'disabled'
  | 'not-configured'
  | 'authentication'
  | 'invalid-request'
  | 'invalid-response'
  | 'rate-limit'
  | 'timeout'
  | 'network'
  | 'server';

/**
 * All cloud collection errors are recoverable by design. Callers should keep
 * the deterministic local suggestions when one of these is thrown.
 */
export class CloudCollectionSuggestionError extends Error {
  readonly recoverable = true;

  constructor(
    message: string,
    readonly code: CloudCollectionSuggestionErrorCode,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'CloudCollectionSuggestionError';
  }
}

export type CloudCollectionRequestOptions = {
  /** Must reflect both cloud-analysis consent and the collection sub-setting. */
  enabled: boolean;
  minimumEvidenceCount?: number;
  timeoutMs?: number;
};

export type CloudCollectionValidationContext = {
  screenshots: readonly CloudCollectionScreenshotMetadata[];
  collections: readonly Pick<Collection, 'name'>[];
  minimumEvidenceCount: number;
  now?: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function exactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const actual = Object.keys(value).sort();
  const sortedExpected = [...expected].sort();
  return actual.length === sortedExpected.length
    && actual.every((key, index) => key === sortedExpected[index]);
}

function compactString(value: unknown, maximumLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const compact = value.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  if (!compact) return undefined;
  return compact.slice(0, maximumLength);
}

function uniqueCompactStrings(
  values: readonly unknown[] | undefined,
  maximumItems: number,
  maximumLength: number,
): string[] {
  if (!values) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const compact = compactString(value, maximumLength);
    if (!compact) continue;
    const key = compact.toLocaleLowerCase('en-US');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(compact);
    if (result.length >= maximumItems) break;
  }
  return result;
}

function boundedMinimumEvidenceCount(value: number | undefined): number {
  if (value === undefined) return 3;
  if (!Number.isInteger(value) || value < 2 || value > 10) {
    throw new CloudCollectionSuggestionError(
      'Cloud collection suggestions require an evidence count between 2 and 10.',
      'invalid-request',
    );
  }
  return value;
}

function entityMetadata(screenshot: ScreenshotItem): CloudCollectionEntityMetadata | undefined {
  const entries: [keyof CloudCollectionEntityMetadata, string | undefined][] = [
    ['place', screenshot.detectedPlace],
    ['product', screenshot.detectedProduct],
    ['event', screenshot.detectedEvent],
    ['date', screenshot.detectedDate],
    ['price', screenshot.detectedPrice],
  ];
  const entities: CloudCollectionEntityMetadata = {};
  for (const [key, value] of entries) {
    const compact = compactString(value, MAX_ENTITY_LENGTH);
    if (compact) entities[key] = compact;
  }
  return Object.keys(entities).length ? entities : undefined;
}

/**
 * Build the only payload allowed to leave the device for collection grouping.
 * imageUri, thumbnailUri, source URLs, notes, and image bytes are deliberately
 * absent. OCR is reduced to a short whitespace-normalized snippet.
 */
export function buildCloudCollectionRequest(
  screenshots: readonly ScreenshotItem[],
  collections: readonly Collection[],
  minimumEvidenceCount?: number,
): CloudCollectionRequestPayload {
  const minimum = boundedMinimumEvidenceCount(minimumEvidenceCount);
  const orderedScreenshots = [...screenshots]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id, 'en'))
    .slice(0, MAX_SCREENSHOTS);
  const seenIds = new Set<string>();
  const metadata = orderedScreenshots.map(screenshot => {
    const id = compactString(screenshot.id, 128);
    if (!id || id !== screenshot.id.trim() || seenIds.has(id)) {
      throw new CloudCollectionSuggestionError(
        'Screenshot metadata contains a missing or duplicate ID.',
        'invalid-request',
      );
    }
    seenIds.add(id);
    const title = compactString(screenshot.title, MAX_TITLE_LENGTH);
    const textSnippet = compactString(screenshot.extractedText, MAX_TEXT_SNIPPET_LENGTH);
    const tags = uniqueCompactStrings(screenshot.tags, MAX_TAGS, MAX_TAG_LENGTH);
    const entities = entityMetadata(screenshot);
    return {
      id,
      ...(title ? {title} : {}),
      ...(textSnippet ? {textSnippet} : {}),
      tags,
      ...(entities ? {entities} : {}),
    };
  });

  if (metadata.length < minimum) {
    throw new CloudCollectionSuggestionError(
      `At least ${minimum} screenshots are needed for a cloud collection suggestion.`,
      'invalid-request',
    );
  }

  const existingCollectionNames = uniqueCompactStrings(
    collections.map(collection => collection.name),
    MAX_COLLECTION_NAMES,
    80,
  );
  return {
    metadataVersion: '1',
    minimumEvidenceCount: minimum,
    screenshots: metadata,
    existingCollectionNames,
  };
}

function responseError(detail: string): CloudCollectionSuggestionError {
  return new CloudCollectionSuggestionError(
    `Cloud collection suggestions returned invalid data (${detail}). Local suggestions were kept.`,
    'invalid-response',
  );
}

function strictNonEmptyString(value: unknown, maximumLength: number, field: string): string {
  if (typeof value !== 'string') throw responseError(`${field} is not a string`);
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maximumLength || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(trimmed)) {
    throw responseError(`${field} is empty or too long`);
  }
  return trimmed;
}

function strictStringArray(
  value: unknown,
  field: string,
  minimumItems: number,
  maximumItems: number,
  maximumLength: number,
): string[] {
  if (!Array.isArray(value) || value.length < minimumItems || value.length > maximumItems) {
    throw responseError(`${field} has an invalid item count`);
  }
  const result = value.map(item => strictNonEmptyString(item, maximumLength, field));
  const normalized = result.map(item => item.toLocaleLowerCase('en-US'));
  if (new Set(normalized).size !== result.length) throw responseError(`${field} contains duplicates`);
  return result;
}

function proposalTokens(name: string, keywords: readonly string[]): Set<string> {
  return new Set(
    tokenizeCollectionText([name, ...keywords].join(' ')).map(token => token.token),
  );
}

function metadataTokens(screenshot: CloudCollectionScreenshotMetadata): Set<string> {
  const entities = screenshot.entities ? Object.values(screenshot.entities) : [];
  const text = [screenshot.title, screenshot.textSnippet, ...screenshot.tags, ...entities]
    .filter((value): value is string => Boolean(value))
    .join(' ');
  return new Set(tokenizeCollectionText(text).map(token => token.token));
}

function hasProposalEvidence(
  screenshot: CloudCollectionScreenshotMetadata,
  evidenceTokens: ReadonlySet<string>,
): boolean {
  for (const token of metadataTokens(screenshot)) if (evidenceTokens.has(token)) return true;
  return false;
}

function parseWireSuggestion(
  value: unknown,
  index: number,
  context: CloudCollectionValidationContext,
  screenshotById: ReadonlyMap<string, CloudCollectionScreenshotMetadata>,
): WireSuggestion {
  if (!isRecord(value) || !exactKeys(value, ['name', 'screenshotIds', 'keywords', 'reason', 'confidence'])) {
    throw responseError(`suggestion ${index + 1} has unexpected fields`);
  }
  const name = strictNonEmptyString(value.name, 80, 'name');
  if (!normalizeCollectionName(name)) throw responseError('name has no meaningful characters');
  const screenshotIds = strictStringArray(
    value.screenshotIds,
    'screenshotIds',
    context.minimumEvidenceCount,
    MAX_SCREENSHOTS,
    128,
  );
  for (const screenshotId of screenshotIds) {
    if (!screenshotById.has(screenshotId)) throw responseError(`unknown screenshot ID ${screenshotId}`);
  }
  const keywords = strictStringArray(value.keywords, 'keywords', 1, 8, 60);
  const reason = strictNonEmptyString(value.reason, 300, 'reason');
  if (typeof value.confidence !== 'number' || !Number.isFinite(value.confidence)
    || value.confidence < 0 || value.confidence > 1) {
    throw responseError('confidence must be between 0 and 1');
  }
  const evidenceTokens = proposalTokens(name, keywords);
  for (const screenshotId of screenshotIds) {
    const screenshot = screenshotById.get(screenshotId)!;
    if (!hasProposalEvidence(screenshot, evidenceTokens)) {
      throw responseError(`screenshot ${screenshotId} has no matching evidence`);
    }
  }
  return {name, screenshotIds, keywords, reason, confidence: value.confidence};
}

function suggestionId(suggestion: WireSuggestion, now: string, index: number): string {
  const seed = `${suggestion.name}|${suggestion.screenshotIds.slice().sort().join('|')}`;
  let hash = 2166136261;
  for (let offset = 0; offset < seed.length; offset += 1) {
    hash ^= seed.charCodeAt(offset);
    hash = Math.imul(hash, 16777619);
  }
  return `cloud-${Date.parse(now).toString(36)}-${index}-${(hash >>> 0).toString(36)}`;
}

/**
 * Validate the response again on device rather than trusting the Edge
 * Function. Validation is all-or-nothing so malformed cloud output cleanly
 * falls back to the local engine instead of partially changing user data.
 */
export function validateCloudCollectionResponse(
  value: unknown,
  context: CloudCollectionValidationContext,
): SuggestedCollection[] {
  if (!Number.isInteger(context.minimumEvidenceCount)
    || context.minimumEvidenceCount < 2 || context.minimumEvidenceCount > 10) {
    throw responseError('minimum evidence count is invalid');
  }
  if (!isRecord(value) || !exactKeys(value, ['suggestions']) || !Array.isArray(value.suggestions)
    || value.suggestions.length > 5) {
    throw responseError('response envelope is malformed');
  }
  const screenshotById = new Map(context.screenshots.map(screenshot => [screenshot.id, screenshot]));
  if (screenshotById.size !== context.screenshots.length) throw responseError('request IDs are not unique');
  const parsed = value.suggestions.map((suggestion, index) =>
    parseWireSuggestion(suggestion, index, context, screenshotById));

  const knownNames = context.collections.map(collection => collection.name);
  const acceptedNames: string[] = [];
  for (const suggestion of parsed) {
    if ([...knownNames, ...acceptedNames].some(name => areCollectionNamesSimilar(name, suggestion.name))) {
      throw responseError(`collection name ${suggestion.name} is a duplicate`);
    }
    acceptedNames.push(suggestion.name);
  }

  const now = context.now ?? new Date().toISOString();
  return parsed.map((suggestion, index) => ({
    id: suggestionId(suggestion, now, index),
    proposedName: suggestion.name,
    normalizedName: normalizeCollectionName(suggestion.name),
    screenshotIds: suggestion.screenshotIds,
    evidenceCount: suggestion.screenshotIds.length,
    confidence: suggestion.confidence,
    keywords: suggestion.keywords,
    reasons: [suggestion.reason],
    status: 'pending',
    createdAt: now,
    updatedAt: now,
    algorithmVersion: CLOUD_COLLECTION_ALGORITHM_VERSION,
  }));
}

function statusError(status: number, serverMessage?: string): CloudCollectionSuggestionError {
  if (status === 401) {
    return new CloudCollectionSuggestionError(
      'Cloud collection sign-in was rejected. Local suggestions were kept.',
      'authentication',
      status,
    );
  }
  if (status === 429) {
    return new CloudCollectionSuggestionError(
      'Cloud collection suggestions are temporarily rate-limited. Local suggestions were kept.',
      'rate-limit',
      status,
    );
  }
  if (status === 400 || status === 413 || status === 422) {
    return new CloudCollectionSuggestionError(
      serverMessage || 'Cloud collection metadata was rejected. Local suggestions were kept.',
      'invalid-request',
      status,
    );
  }
  if (status === 504) {
    return new CloudCollectionSuggestionError(
      'Cloud collection suggestions timed out. Local suggestions were kept.',
      'timeout',
      status,
    );
  }
  return new CloudCollectionSuggestionError(
    serverMessage || 'Cloud collection suggestions are unavailable. Local suggestions were kept.',
    'server',
    status,
  );
}

export async function requestCloudCollectionSuggestions(
  screenshots: readonly ScreenshotItem[],
  collections: readonly Collection[],
  options: CloudCollectionRequestOptions,
): Promise<SuggestedCollection[]> {
  if (!options.enabled) {
    throw new CloudCollectionSuggestionError(
      'Cloud collection suggestions are disabled. Local suggestions were used.',
      'disabled',
    );
  }
  if (!endpoint) {
    throw new CloudCollectionSuggestionError(
      'Cloud collection suggestions are not configured. Local suggestions were used.',
      'not-configured',
    );
  }
  const payload = buildCloudCollectionRequest(
    screenshots,
    collections,
    options.minimumEvidenceCount,
  );
  let accessToken: string;
  try {
    // Keep the pure metadata builder and validator usable offline (and in
    // tests) without initializing the React Native Supabase/AsyncStorage
    // client. Authentication is loaded only when an opted-in request starts.
    const {getAnonymousAccessToken} = await import('@/services/supabase');
    accessToken = await getAnonymousAccessToken();
  } catch {
    throw new CloudCollectionSuggestionError(
      'Supabase sign-in failed. Local suggestions were kept.',
      'authentication',
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response.ok) {
      let serverMessage: string | undefined;
      try {
        const errorBody = await response.json() as {error?: unknown};
        if (typeof errorBody.error === 'string') serverMessage = errorBody.error;
      } catch {}
      throw statusError(response.status, serverMessage);
    }
    let result: unknown;
    try {
      result = await response.json();
    } catch {
      throw responseError('response is not JSON');
    }
    return validateCloudCollectionResponse(result, {
      screenshots: payload.screenshots,
      collections,
      minimumEvidenceCount: payload.minimumEvidenceCount,
    });
  } catch (error) {
    if (error instanceof CloudCollectionSuggestionError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      throw new CloudCollectionSuggestionError(
        'Cloud collection suggestions timed out. Local suggestions were kept.',
        'timeout',
      );
    }
    throw new CloudCollectionSuggestionError(
      'Cloud collection suggestions could not be reached. Local suggestions were kept.',
      'network',
    );
  } finally {
    clearTimeout(timeout);
  }
}
