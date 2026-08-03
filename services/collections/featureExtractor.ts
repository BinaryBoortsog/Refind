export type SmartCollectionScreenshot = {
  id: string;
  title?: string;
  extractedText?: string;
  summary?: string;
  tags?: readonly string[];
  source?: string;
  sourceUrl?: string;
  userNote?: string;
  savedReason?: string;
  sharedText?: string;
  detectedDate?: string;
  detectedPlace?: string;
  detectedPrice?: string;
  detectedProduct?: string;
  detectedEvent?: string;
  filename?: string;
  fileName?: string;
  imageUri?: string;
  importOrigin?: string;
  status?: string;
  updatedAt?: string;
  collectionId?: string;
  categoryId?: string;
  legacyCategoryName?: string;
};

export type FeatureField =
  | 'title'
  | 'ocr'
  | 'summary'
  | 'tag'
  | 'source'
  | 'url'
  | 'note'
  | 'reason'
  | 'shared-text'
  | 'place'
  | 'product'
  | 'event'
  | 'date'
  | 'price'
  | 'legacy-category'
  | 'filename';

export type FeatureToken = {
  token: string;
  display: string;
  weight: number;
  fields: FeatureField[];
  generated: boolean;
};

export type ExtractedScreenshotFeatures = {
  screenshotId: string;
  tokens: FeatureToken[];
  tokenWeights: Readonly<Record<string, number>>;
};

type WeightedField = {
  field: FeatureField;
  value?: string;
  weight: number;
};

const FIELD_WEIGHTS: Record<FeatureField, number> = {
  title: 0.92,
  ocr: 0.45,
  summary: 0.64,
  tag: 1,
  source: 0.16,
  url: 0.28,
  note: 0.68,
  reason: 0.64,
  'shared-text': 0.48,
  place: 1,
  product: 1,
  event: 1,
  date: 0.38,
  price: 0.42,
  'legacy-category': 0.58,
  filename: 0.18,
};

const ENGLISH_STOP_WORDS = new Set([
  'a', 'about', 'all', 'also', 'an', 'and', 'are', 'as', 'at', 'be', 'been',
  'but', 'by', 'can', 'could', 'did', 'do', 'does', 'for', 'from', 'get', 'has',
  'have', 'here', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'just',
  'more', 'my', 'new', 'no', 'not', 'of', 'on', 'or', 'our', 'out', 'save',
  'saved', 'screenshot', 'screenshots', 'see', 'so', 'some', 'that', 'the',
  'their', 'them', 'there', 'these', 'they', 'this', 'to', 'up', 'use', 'was',
  'we', 'were', 'what', 'when', 'where', 'which', 'will', 'with', 'you', 'your',
  'image', 'images', 'photo', 'photos', 'refind', 'tap', 'view',
]);

const KOREAN_STOP_WORDS = new Set([
  '그리고', '그러나', '또는', '및', '에서', '이것', '저것', '하는',
  '하고', '할', '있다', '없다', '대한', '관련', '저장', '사진', '이미지',
  '스크린샷', '스크린샷들', '화면', '캡처', '캡쳐', '보기', '새로운',
]);

const CAMERA_FILENAME_PATTERN = /(?:^|[/\\])(?:img|dsc|pxl|camera)[_-]?\d{4,}/i;
const SCREENSHOT_BOILERPLATE_PATTERN = /^(?:screenshot|screen[_ -]?shot|스크린샷|캡처|캡쳐)[_ -]?\d*/i;
const FEATURE_CACHE_VERSION = 'collection-features-v1';
const MAX_FEATURE_CACHE_ENTRIES = 500;
const featureCache = new Map<string, {signature: string; features: ExtractedScreenshotFeatures}>();

export function isLikelyCameraFilename(value: string): boolean {
  return CAMERA_FILENAME_PATTERN.test(value);
}

function safeSingularizeEnglishToken(token: string): string {
  if (token.length < 4 || !/^[a-z]+$/.test(token)) return token;
  if (token.endsWith('ies') && token.length > 4) return `${token.slice(0, -3)}y`;
  if (token.endsWith('sses')) return token.slice(0, -2);
  if (token.endsWith('s') && !token.endsWith('ss') && !token.endsWith('us') && !token.endsWith('is')) {
    return token.slice(0, -1);
  }
  return token;
}

export function normalizeFeatureToken(value: string): string {
  const normalized = value.normalize('NFKC').toLocaleLowerCase('en-US').replace(/[.,]$/g, '');
  return safeSingularizeEnglishToken(normalized);
}

function isHangulToken(value: string): boolean {
  return /^\p{Script=Hangul}+$/u.test(value);
}

function isNumericTokenUseful(token: string): boolean {
  const compact = token.replace(/[,.]/g, '');
  if (!/^\d+$/.test(compact)) return true;
  const asNumber = Number(compact);
  if (compact.length === 4 && asNumber >= 1900 && asNumber <= 2199) return true;
  return compact.length >= 2;
}

export type TokenizedText = {
  token: string;
  display: string;
  generated: boolean;
};

/**
 * Practical Unicode tokenization for English, Korean, and mixed text. For an
 * unspaced Hangul run we add low-weight 2–3 character comparison n-grams; this
 * helps match strings such as "서울맛집" and "서울카페" while the full word is
 * still preserved. It is intentionally not described as morphological NLP.
 */
export function tokenizeCollectionText(value: string): TokenizedText[] {
  const prepared = value
    .normalize('NFKC')
    .replace(/[-_/|\\]+/g, ' ')
    .replace(/\s+/g, ' ');
  const matches = prepared.match(/[\p{Script=Hangul}]+|[\p{Script=Latin}][\p{Script=Latin}\p{N}+#.]*|\p{N}+(?:[.,]\p{N}+)?/gu) ?? [];
  const result: TokenizedText[] = [];
  const seen = new Set<string>();

  const add = (display: string, generated: boolean) => {
    const token = normalizeFeatureToken(display);
    if (!token || seen.has(`${token}:${generated ? 'g' : 'w'}`)) return;
    if (ENGLISH_STOP_WORDS.has(token) || KOREAN_STOP_WORDS.has(token)) return;
    if (!isNumericTokenUseful(token)) return;
    if (token.length === 1 && !/^\d$/u.test(token)) return;
    seen.add(`${token}:${generated ? 'g' : 'w'}`);
    result.push({token, display, generated});
  };

  for (const match of matches) {
    add(match, false);
    if (!isHangulToken(match) || match.length < 4 || match.length > 14) continue;
    for (const size of [2, 3]) {
      if (match.length <= size) continue;
      for (let index = 0; index <= match.length - size; index += 1) {
        add(match.slice(index, index + size), true);
      }
    }
  }

  return result;
}

function filenameFromScreenshot(screenshot: SmartCollectionScreenshot): string | undefined {
  if (screenshot.filename ?? screenshot.fileName) return screenshot.filename ?? screenshot.fileName;
  if (!screenshot.imageUri) return undefined;
  const withoutQuery = screenshot.imageUri.split(/[?#]/, 1)[0];
  return withoutQuery.split('/').pop();
}

function featureInputSignature(screenshot: SmartCollectionScreenshot): string {
  const serialized = JSON.stringify([
    FEATURE_CACHE_VERSION,
    screenshot.id,
    screenshot.updatedAt,
    screenshot.title,
    screenshot.extractedText,
    screenshot.summary,
    screenshot.tags,
    screenshot.source,
    screenshot.sourceUrl,
    screenshot.userNote,
    screenshot.savedReason,
    screenshot.sharedText,
    screenshot.detectedDate,
    screenshot.detectedPlace,
    screenshot.detectedPrice,
    screenshot.detectedProduct,
    screenshot.detectedEvent,
    filenameFromScreenshot(screenshot),
    screenshot.legacyCategoryName,
    screenshot.categoryId,
  ]);
  let first = 2166136261;
  let second = 0x9e3779b9;
  for (let index = 0; index < serialized.length; index += 1) {
    const code = serialized.charCodeAt(index);
    first = Math.imul(first ^ code, 16777619);
    second = Math.imul(second ^ (code + index), 2246822519);
  }
  return `${serialized.length}:${first >>> 0}:${second >>> 0}`;
}

function computeScreenshotFeatures(screenshot: SmartCollectionScreenshot): ExtractedScreenshotFeatures {
  const weightedFields: WeightedField[] = [
    {field: 'title', value: screenshot.title, weight: FIELD_WEIGHTS.title},
    {field: 'ocr', value: screenshot.extractedText, weight: FIELD_WEIGHTS.ocr},
    {field: 'summary', value: screenshot.summary, weight: FIELD_WEIGHTS.summary},
    {field: 'source', value: screenshot.source, weight: FIELD_WEIGHTS.source},
    {field: 'url', value: screenshot.sourceUrl, weight: FIELD_WEIGHTS.url},
    {field: 'note', value: screenshot.userNote, weight: FIELD_WEIGHTS.note},
    {field: 'reason', value: screenshot.savedReason, weight: FIELD_WEIGHTS.reason},
    {field: 'shared-text', value: screenshot.sharedText, weight: FIELD_WEIGHTS['shared-text']},
    {field: 'place', value: screenshot.detectedPlace, weight: FIELD_WEIGHTS.place},
    {field: 'product', value: screenshot.detectedProduct, weight: FIELD_WEIGHTS.product},
    {field: 'event', value: screenshot.detectedEvent, weight: FIELD_WEIGHTS.event},
    {field: 'date', value: screenshot.detectedDate, weight: FIELD_WEIGHTS.date},
    {field: 'price', value: screenshot.detectedPrice, weight: FIELD_WEIGHTS.price},
    {field: 'legacy-category', value: screenshot.legacyCategoryName ?? screenshot.categoryId, weight: FIELD_WEIGHTS['legacy-category']},
  ];

  for (const tag of screenshot.tags ?? []) {
    weightedFields.push({field: 'tag', value: tag, weight: FIELD_WEIGHTS.tag});
  }

  const filename = filenameFromScreenshot(screenshot);
  if (filename && !isLikelyCameraFilename(filename) && !SCREENSHOT_BOILERPLATE_PATTERN.test(filename)) {
    weightedFields.push({field: 'filename', value: filename, weight: FIELD_WEIGHTS.filename});
  }

  const tokenMap = new Map<string, FeatureToken>();
  for (const {field, value, weight} of weightedFields) {
    if (!value) continue;
    for (const tokenized of tokenizeCollectionText(value)) {
      const tokenWeight = weight * (tokenized.generated ? 0.72 : 1);
      const current = tokenMap.get(tokenized.token);
      if (!current) {
        tokenMap.set(tokenized.token, {
          token: tokenized.token,
          display: tokenized.display,
          weight: tokenWeight,
          fields: [field],
          generated: tokenized.generated,
        });
        continue;
      }

      current.weight = Math.max(current.weight, tokenWeight);
      if (!current.fields.includes(field)) current.fields.push(field);
      if (!tokenized.generated) {
        current.generated = false;
        current.display = tokenized.display;
      }
    }
  }

  const tokens = Array.from(tokenMap.values())
    .map(token => ({...token, fields: [...token.fields].sort()}))
    .sort((a, b) => b.weight - a.weight || a.token.localeCompare(b.token, 'en'));
  const tokenWeights: Record<string, number> = {};
  for (const token of tokens) tokenWeights[token.token] = token.weight;

  return {screenshotId: screenshot.id, tokens, tokenWeights};
}

export function extractScreenshotFeatures(screenshot: SmartCollectionScreenshot): ExtractedScreenshotFeatures {
  const signature = featureInputSignature(screenshot);
  const cached = featureCache.get(screenshot.id);
  if (cached?.signature === signature) {
    // Refresh insertion order for the bounded LRU cache.
    featureCache.delete(screenshot.id);
    featureCache.set(screenshot.id, cached);
    return cached.features;
  }
  const features = computeScreenshotFeatures(screenshot);
  featureCache.delete(screenshot.id);
  featureCache.set(screenshot.id, {signature, features});
  if (featureCache.size > MAX_FEATURE_CACHE_ENTRIES) {
    const oldest = featureCache.keys().next().value as string | undefined;
    if (oldest) featureCache.delete(oldest);
  }
  return features;
}

export function clearScreenshotFeatureCache() {
  featureCache.clear();
}

export function evictScreenshotFeatureCache(screenshotId: string) {
  featureCache.delete(screenshotId);
}

export function extractScreenshotFeatureBatch(
  screenshots: readonly SmartCollectionScreenshot[],
): ExtractedScreenshotFeatures[] {
  return [...screenshots]
    .sort((a, b) => a.id.localeCompare(b.id, 'en'))
    .map(extractScreenshotFeatures);
}
