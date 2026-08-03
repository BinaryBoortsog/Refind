const CONNECTOR_WORDS = new Set([
  'a', 'an', 'and', 'for', 'in', 'of', 'the', 'to', 'with',
  '과', '및', '에', '의', '을', '를', '으로', '로',
]);

export function isCollectionArchived(collection: {isArchived?: boolean; archivedAt?: string}): boolean {
  return Boolean(collection.isArchived || collection.archivedAt);
}

// These aliases are deliberately small. They cover obvious collection-name
// variants without pretending to provide semantic or Korean NLP.
const NAME_ALIASES: Record<string, string> = {
  trip: 'travel',
  trips: 'travel',
  vacation: 'travel',
  vacations: 'travel',
  travelling: 'travel',
  traveling: 'travel',
  restaurant: 'restaurant',
  restaurants: 'restaurant',
  cafe: 'cafe',
  cafes: 'cafe',
  café: 'cafe',
  cafés: 'cafe',
};

const BROAD_NAME_MODIFIERS = new Set([
  'idea', 'ideas', 'place', 'places', 'recommendation', 'recommendations',
  'comparison', 'event', 'learning', 'plan', 'plans', 'save', 'saved', 'thing',
  'things', 'travel',
]);

function singularizeEnglishWord(word: string): string {
  if (word.length < 4 || !/^[a-z]+$/.test(word)) return word;
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith('sses')) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us') && !word.endsWith('is')) {
    return word.slice(0, -1);
  }
  return word;
}

function canonicalNameToken(rawToken: string): string {
  const lower = rawToken.toLocaleLowerCase('en-US');
  return NAME_ALIASES[lower] ?? NAME_ALIASES[singularizeEnglishWord(lower)] ?? singularizeEnglishWord(lower);
}

export function normalizedCollectionNameTokens(name: string): string[] {
  const normalized = name
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replace(/[\p{P}\p{S}_]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) return [];

  return Array.from(new Set(
    normalized
      .split(' ')
      .map(canonicalNameToken)
      .filter(token => token && !CONNECTOR_WORDS.has(token)),
  )).sort((a, b) => a.localeCompare(b, 'en'));
}

/**
 * Normalized names are for comparison and stable keys only. The user's visible
 * spelling and capitalization must remain untouched elsewhere.
 */
export function normalizeCollectionName(name: string): string {
  return normalizedCollectionNameTokens(name).join(' ');
}

function setIntersectionSize(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  let count = 0;
  for (const value of a) if (b.has(value)) count += 1;
  return count;
}

export function collectionNameSimilarity(a: string, b: string): number {
  const aTokens = normalizedCollectionNameTokens(a);
  const bTokens = normalizedCollectionNameTokens(b);
  if (!aTokens.length || !bTokens.length) return 0;

  const normalizedA = aTokens.join(' ');
  const normalizedB = bTokens.join(' ');
  if (normalizedA === normalizedB) return 1;

  const aSet = new Set(aTokens);
  const bSet = new Set(bTokens);
  const intersection = setIntersectionSize(aSet, bSet);
  if (!intersection) return 0;

  const union = new Set([...aTokens, ...bTokens]).size;
  const jaccard = intersection / union;
  const containment = intersection / Math.min(aSet.size, bSet.size);
  let similarity = (jaccard * 0.65) + (containment * 0.35);

  // "Travel", "Travel ideas", and "Places to travel" are usually not useful
  // separate suggestions. Restrict this boost to known broad modifiers so a
  // specific name such as "Japan travel" is not folded into "Travel".
  if (containment === 1 && Math.min(aSet.size, bSet.size) === 1) {
    const extraTokens = (aSet.size > bSet.size ? aTokens : bTokens)
      .filter(token => !(aSet.size > bSet.size ? bSet : aSet).has(token));
    if (extraTokens.length && extraTokens.every(token => BROAD_NAME_MODIFIERS.has(token))) {
      similarity = Math.max(similarity, 0.86);
    }
  }

  return Math.min(1, similarity);
}

export function areCollectionNamesSimilar(a: string, b: string, threshold = 0.72): boolean {
  return collectionNameSimilarity(a, b) >= threshold;
}

export function tokenSetSimilarity(a: readonly string[], b: readonly string[]): number {
  if (!a.length || !b.length) return 0;
  const aSet = new Set(a.flatMap(normalizedCollectionNameTokens));
  const bSet = new Set(b.flatMap(normalizedCollectionNameTokens));
  if (!aSet.size || !bSet.size) return 0;
  const intersection = setIntersectionSize(aSet, bSet);
  if (!intersection) return 0;
  return intersection / new Set([...aSet, ...bSet]).size;
}
