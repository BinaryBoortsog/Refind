import { createClient } from "@supabase/supabase-js";
import {consumeReFindAiQuota} from '../_shared/aiQuota.ts';

declare const Deno: {
  serve: typeof globalThis.fetch extends never ? never : (handler: (req: Request) => Response | Promise<Response>) => void;
  env: {
    get(key: string): string | undefined;
  };
};

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const jsonResponse = (body: unknown, status = 200) => new Response(
  JSON.stringify(body),
  {status, headers: {...cors, 'Content-Type': 'application/json'}},
);

const MAX_REQUEST_BYTES = 256 * 1024;
const MAX_SCREENSHOTS = 120;
const MAX_COLLECTION_NAMES = 100;
const MAX_PROVIDER_SUGGESTIONS = 5;
const PROVIDER_TIMEOUT_MS = 20_000;

async function readBodyWithLimit(req: Request, maximumBytes: number): Promise<string | undefined> {
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maximumBytes) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
}

type UnknownRecord = Record<string, unknown>;
interface EntityMetadata {
  place?: string;
  product?: string;
  event?: string;
  date?: string;
  price?: string;
}
interface ScreenshotMetadata {
  id: string;
  title?: string;
  textSnippet?: string;
  tags: string[];
  entities?: EntityMetadata;
}
interface RequestPayload {
  metadataVersion: '1';
  minimumEvidenceCount: number;
  screenshots: ScreenshotMetadata[];
  existingCollectionNames: string[];
}
interface ValidSuggestion {
  name: string;
  screenshotIds: string[];
  keywords: string[];
  reason: string;
  confidence: number;
}

interface ProviderMessage {
  content?: unknown;
}

interface ProviderChoice {
  message?: unknown;
}

interface ProviderResponse {
  choices?: ProviderChoice[];
}

class ValidationError extends Error {}

const isRecord = (value: unknown): value is UnknownRecord =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function hasOnlyKeys(value: UnknownRecord, allowed: readonly string[]): boolean {
  const allowedSet = new Set(allowed);
  return Object.keys(value).every(key => allowedSet.has(key));
}

function requireString(value: unknown, field: string, maximumLength: number): string {
  if (typeof value !== 'string') throw new ValidationError(`${field} must be a string`);
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maximumLength
    || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(trimmed)) {
    throw new ValidationError(`${field} is empty or too long`);
  }
  return trimmed;
}

function optionalString(value: unknown, field: string, maximumLength: number): string | undefined {
  if (value === undefined) return undefined;
  return requireString(value, field, maximumLength);
}

function requireStringArray(
  value: unknown,
  field: string,
  minimumItems: number,
  maximumItems: number,
  maximumLength: number,
): string[] {
  if (!Array.isArray(value) || value.length < minimumItems || value.length > maximumItems) {
    throw new ValidationError(`${field} has an invalid item count`);
  }
  const strings = value.map(item => requireString(item, field, maximumLength));
  const normalized = strings.map(item => item.toLocaleLowerCase('en-US'));
  if (new Set(normalized).size !== strings.length) {
    throw new ValidationError(`${field} contains duplicates`);
  }
  return strings;
}

function parseEntities(value: unknown): EntityMetadata | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value) || !hasOnlyKeys(value, ['place', 'product', 'event', 'date', 'price'])) {
    throw new ValidationError('entities contains unsupported fields');
  }
  const result: EntityMetadata = {};
  for (const key of ['place', 'product', 'event', 'date', 'price'] as const) {
    const parsed = optionalString(value[key], `entities.${key}`, 120);
    if (parsed) result[key] = parsed;
  }
  if (!Object.keys(result).length) throw new ValidationError('entities must not be empty');
  return result;
}

function parseRequest(value: unknown): RequestPayload {
  if (!isRecord(value)
    || !hasOnlyKeys(value, ['metadataVersion', 'minimumEvidenceCount', 'screenshots', 'existingCollectionNames'])
    || value.metadataVersion !== '1') {
    throw new ValidationError('Unsupported collection metadata payload');
  }
  const minimumEvidenceCount = value.minimumEvidenceCount;
  if (!Number.isInteger(minimumEvidenceCount) || (minimumEvidenceCount as number) < 2
    || (minimumEvidenceCount as number) > 10) {
    throw new ValidationError('minimumEvidenceCount must be between 2 and 10');
  }
  if (!Array.isArray(value.screenshots)
    || value.screenshots.length < (minimumEvidenceCount as number)
    || value.screenshots.length > MAX_SCREENSHOTS) {
    throw new ValidationError('screenshots has an invalid item count');
  }

  const ids = new Set<string>();
  const screenshots = value.screenshots.map((item, index): ScreenshotMetadata => {
    if (!isRecord(item)
      || !hasOnlyKeys(item, ['id', 'title', 'textSnippet', 'tags', 'entities'])
      || !Object.prototype.hasOwnProperty.call(item, 'id')
      || !Object.prototype.hasOwnProperty.call(item, 'tags')) {
      // Unknown keys are rejected. This is also what prevents image bytes,
      // imageUri, thumbnails, notes, and other local-only fields being sent.
      throw new ValidationError(`screenshots[${index}] contains unsupported fields`);
    }
    const id = requireString(item.id, `screenshots[${index}].id`, 128);
    if (ids.has(id)) throw new ValidationError('screenshot IDs must be unique');
    ids.add(id);
    const title = optionalString(item.title, `screenshots[${index}].title`, 160);
    const textSnippet = optionalString(item.textSnippet, `screenshots[${index}].textSnippet`, 600);
    const tags = requireStringArray(item.tags, `screenshots[${index}].tags`, 0, 12, 48);
    const entities = parseEntities(item.entities);
    return {
      id,
      ...(title ? {title} : {}),
      ...(textSnippet ? {textSnippet} : {}),
      tags,
      ...(entities ? {entities} : {}),
    };
  });
  const existingCollectionNames = requireStringArray(
    value.existingCollectionNames,
    'existingCollectionNames',
    0,
    MAX_COLLECTION_NAMES,
    80,
  );
  return {
    metadataVersion: '1',
    minimumEvidenceCount: minimumEvidenceCount as number,
    screenshots,
    existingCollectionNames,
  };
}

const NAME_ALIASES: Record<string, string> = {
  trip: 'travel',
  trips: 'travel',
  vacation: 'travel',
  vacations: 'travel',
  restaurant: 'restaurant',
  restaurants: 'restaurant',
  cafe: 'cafe',
  cafes: 'cafe',
  'café': 'cafe',
  'cafés': 'cafe',
};
const CONNECTORS = new Set(['a', 'an', 'and', 'for', 'in', 'of', 'the', 'to', 'with', '과', '및', '에', '의']);
const BROAD_NAME_MODIFIERS = new Set([
  'idea', 'ideas', 'place', 'places', 'recommendation', 'recommendations',
  'save', 'saved', 'thing', 'things',
]);

function singularize(value: string): string {
  if (value.length < 4 || !/^[a-z]+$/u.test(value)) return value;
  if (value.endsWith('ies') && value.length > 4) return `${value.slice(0, -3)}y`;
  if (value.endsWith('s') && !value.endsWith('ss') && !value.endsWith('us') && !value.endsWith('is')) {
    return value.slice(0, -1);
  }
  return value;
}

function nameTokens(value: string): string[] {
  const raw = value.normalize('NFKC').toLocaleLowerCase('en-US')
    .replace(/[\p{P}\p{S}_]+/gu, ' ').trim().split(/\s+/u).filter(Boolean);
  return [...new Set(raw.map(token => NAME_ALIASES[token] ?? singularize(token))
    .filter(token => !CONNECTORS.has(token)))].sort();
}

function nameSimilarity(a: string, b: string): number {
  const aTokens = nameTokens(a);
  const bTokens = nameTokens(b);
  if (!aTokens.length || !bTokens.length) return 0;
  if (aTokens.join(' ') === bTokens.join(' ')) return 1;
  const aSet = new Set(aTokens);
  const bSet = new Set(bTokens);
  const intersection = [...aSet].filter(token => bSet.has(token)).length;
  if (!intersection) return 0;
  const union = new Set([...aSet, ...bSet]).size;
  const containment = intersection / Math.min(aSet.size, bSet.size);
  let similarity = (intersection / union * 0.65) + (containment * 0.35);
  if (containment === 1 && Math.min(aSet.size, bSet.size) === 1) {
    const smaller = aSet.size > bSet.size ? bSet : aSet;
    const larger = aSet.size > bSet.size ? aSet : bSet;
    const extras = [...larger].filter(token => !smaller.has(token));
    if (extras.length && extras.every(token => BROAD_NAME_MODIFIERS.has(token))) {
      similarity = Math.max(similarity, 0.86);
    }
  }
  return similarity;
}

function evidenceTokens(value: string): Set<string> {
  const matches = value.normalize('NFKC').toLocaleLowerCase('en-US')
    .match(/[\p{Script=Hangul}]+|[\p{Script=Latin}][\p{Script=Latin}\p{N}+#.]*|\p{N}+(?:[.,]\p{N}+)?/gu) ?? [];
  const result = new Set<string>();
  for (const match of matches) {
    const token = singularize(match.replace(/[.,]$/gu, ''));
    if (token.length > 1 || /^\d$/u.test(token)) result.add(token);
    if (!/^\p{Script=Hangul}+$/u.test(match) || match.length < 4 || match.length > 14) continue;
    for (const size of [2, 3]) {
      for (let index = 0; index <= match.length - size; index += 1) {
        result.add(match.slice(index, index + size));
      }
    }
  }
  return result;
}

function screenshotEvidence(screenshot: ScreenshotMetadata): Set<string> {
  const entities = screenshot.entities ? Object.values(screenshot.entities) : [];
  return evidenceTokens([
    screenshot.title,
    screenshot.textSnippet,
    ...screenshot.tags,
    ...entities,
  ].filter((part): part is string => Boolean(part)).join(' '));
}

function parseProviderResponse(value: unknown, request: RequestPayload): ValidSuggestion[] {
  if (!isRecord(value) || Object.keys(value).length !== 1 || !Array.isArray(value.suggestions)
    || value.suggestions.length > MAX_PROVIDER_SUGGESTIONS) {
    throw new ValidationError('Provider response envelope is invalid');
  }
  const screenshotById = new Map(request.screenshots.map(screenshot => [screenshot.id, screenshot]));
  const knownNames = [...request.existingCollectionNames];
  return value.suggestions.map((item, index): ValidSuggestion => {
    if (!isRecord(item)
      || Object.keys(item).length !== 5
      || !hasOnlyKeys(item, ['name', 'screenshotIds', 'keywords', 'reason', 'confidence'])) {
      throw new ValidationError(`Suggestion ${index + 1} has unexpected fields`);
    }
    const name = requireString(item.name, 'name', 80);
    if (!nameTokens(name).length) throw new ValidationError('Suggestion name is invalid');
    if (knownNames.some(existing => nameSimilarity(existing, name) >= 0.72)) {
      throw new ValidationError('Suggestion duplicates an existing collection name');
    }
    knownNames.push(name);
    const screenshotIds = requireStringArray(
      item.screenshotIds,
      'screenshotIds',
      request.minimumEvidenceCount,
      MAX_SCREENSHOTS,
      128,
    );
    for (const id of screenshotIds) {
      if (!screenshotById.has(id)) throw new ValidationError('Suggestion contains an unknown screenshot ID');
    }
    const keywords = requireStringArray(item.keywords, 'keywords', 1, 8, 60);
    const reason = requireString(item.reason, 'reason', 300);
    if (typeof item.confidence !== 'number' || !Number.isFinite(item.confidence)
      || item.confidence < 0 || item.confidence > 1) {
      throw new ValidationError('Suggestion confidence must be between 0 and 1');
    }
    const proposalEvidence = evidenceTokens([name, ...keywords].join(' '));
    for (const id of screenshotIds) {
      const candidateEvidence = screenshotEvidence(screenshotById.get(id)!);
      if (![...candidateEvidence].some(token => proposalEvidence.has(token))) {
        throw new ValidationError('Suggestion includes a screenshot without matching metadata evidence');
      }
    }
    return {name, screenshotIds, keywords, reason, confidence: item.confidence};
  });
}

function strictModelJson(content: unknown): unknown {
  if (typeof content !== 'string') throw new ValidationError('Provider did not return text JSON');
  try {
    return JSON.parse(content);
  } catch {
    throw new ValidationError('Provider did not return strict JSON');
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', {headers: cors});
  if (req.method !== 'POST') return jsonResponse({error: 'Method not allowed'}, 405);

  try {
    const authorization = req.headers.get('Authorization');
    if (!authorization?.startsWith('Bearer ')) return jsonResponse({error: 'Unauthorized'}, 401);
    const accessToken = authorization.slice('Bearer '.length).trim();
    if (!accessToken) return jsonResponse({error: 'Unauthorized'}, 401);
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    if (!supabaseUrl || !supabaseAnonKey) return jsonResponse({error: 'Service is temporarily unavailable'}, 500);
    const supabase = createClient(supabaseUrl, supabaseAnonKey);
    const {data: {user}, error} = await supabase.auth.getUser(accessToken);
    if (error || !user) return jsonResponse({error: 'Unauthorized'}, 401);

    const declaredLength = Number(req.headers.get('content-length') || 0);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
      return jsonResponse({error: 'Collection metadata is too large'}, 413);
    }
    const requestText = await readBodyWithLimit(req, MAX_REQUEST_BYTES);
    if (requestText === undefined) {
      return jsonResponse({error: 'Collection metadata is too large'}, 413);
    }
    let requestJson: unknown;
    try {
      requestJson = JSON.parse(requestText);
    } catch {
      return jsonResponse({error: 'Request body must be valid JSON'}, 400);
    }
    let payload: RequestPayload;
    try {
      payload = parseRequest(requestJson);
    } catch (parseError) {
      return jsonResponse({error: parseError instanceof Error ? parseError.message : 'Invalid metadata'}, 400);
    }

    let quotaAllowed: boolean;
    try { quotaAllowed = await consumeReFindAiQuota(supabaseUrl, user.id, 'suggest-collections'); }
    catch (quotaError) {
      console.error('Collection quota failure', quotaError instanceof Error ? quotaError.message : 'unknown');
      return jsonResponse({error: 'Cloud suggestions are temporarily unavailable'}, 500);
    }
    if (!quotaAllowed) return jsonResponse({error: 'Cloud suggestion limit reached; try again in an hour'}, 429);

    const apiKey = Deno.env.get('OPENROUTER_API_KEY');
    if (!apiKey) return jsonResponse({error: 'Cloud suggestions are temporarily unavailable'}, 500);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
    let raw: ProviderResponse;
    try {
      const provider = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://refind.app',
          'X-Title': 'ReFind Smart Collections',
        },
        body: JSON.stringify({
          model: Deno.env.get('OPENROUTER_COLLECTION_MODEL')
            || Deno.env.get('OPENROUTER_MODEL')
            || 'openrouter/free',
          temperature: 0,
          max_tokens: 1000,
          messages: [
            {
              role: 'system',
              content: [
                'Suggest at most 5 personalized screenshot collections from the supplied compact metadata.',
                'Return exactly one JSON object and no markdown: {"suggestions":[{"name":"1-4 word name","screenshotIds":["id"],"keywords":["evidence"],"reason":"plain-language reason","confidence":0.0}]}',
                'Use only supplied screenshot IDs. Each screenshot must match at least one returned keyword or the collection name in its metadata.',
                `Every suggestion needs at least ${payload.minimumEvidenceCount} screenshots. Do not duplicate an existing collection name. Return {"suggestions":[]} when evidence is weak.`,
              ].join(' '),
            },
            {
              role: 'user',
              content: JSON.stringify(payload),
            },
          ],
        }),
      });
      if ([404, 429, 503].includes(provider.status)) {
        return jsonResponse({error: 'Cloud suggestions are busy; try again later'}, 429);
      }
      if (!provider.ok) {
        console.error('OpenRouter collection suggestion failure', provider.status);
        return jsonResponse({error: 'Cloud suggestion provider failed'}, 502);
      }
      raw = await provider.json() as ProviderResponse;
    } finally {
      clearTimeout(timeout);
    }
    let suggestions: ValidSuggestion[];
    try {
      const choices = Array.isArray(raw.choices) ? raw.choices : [];
      const firstChoice = choices[0] && typeof choices[0] === 'object' ? choices[0] as UnknownRecord : undefined;
      const message = firstChoice?.message && isRecord(firstChoice.message) ? firstChoice.message : undefined;
      const modelJson = strictModelJson(message?.content);
      suggestions = parseProviderResponse(modelJson, payload);
    } catch (validationError) {
      console.error('Invalid collection suggestion response', validationError instanceof Error ? validationError.message : 'unknown');
      return jsonResponse({error: 'Cloud suggestions returned invalid data'}, 502);
    }
    return jsonResponse({suggestions});
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return jsonResponse({error: 'Cloud suggestions timed out'}, 504);
    }
    console.error('Collection suggestion failure', error instanceof Error ? error.message : 'unknown');
    return jsonResponse({error: 'Cloud suggestions failed'}, 500);
  }
});
