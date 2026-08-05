import {Collection, ScreenshotItem} from '@/types';

export type SearchFilters = {
  collectionId?: string;
  noCollection?: boolean;
  source?: string;
  status?: string;
  favorite?: boolean;
  tag?: string;
  dateFrom?: string;
  dateTo?: string;
  primaryCategory?: string;
  secondaryCategory?: string;
  itemType?: string;
};

export type SearchableCollection = Pick<Collection, 'id' | 'name'> & Partial<Pick<Collection, 'keywords' | 'aliases'>>;

export const normalizeSearchText = (value: string) => value
  .normalize('NFKC')
  .toLocaleLowerCase('en-US')
  .replace(/[\p{P}\p{S}_]+/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim();

export function parseNaturalQuery(query: string): {query: string; filters: SearchFilters} {
  let normalized = normalizeSearchText(query);
  const filters: SearchFilters = {};
  if (/\b(?:unorganized|inbox)\b/u.test(normalized)) filters.status = 'inbox';
  if (/\bneeds? action\b/u.test(normalized)) filters.status = 'needs-action';
  if (/\b(?:favorite|favorites)\b/u.test(normalized)) filters.favorite = true;
  if (/\binstagram\b/u.test(normalized)) filters.source = 'instagram';
  if (/\bno collection\b/u.test(normalized)) filters.noCollection = true;
  normalized = normalized
    .replace(/\b(?:unorganized screenshots?|screenshots? in inbox|needs? action|favorite screenshots?|from instagram|no collection)\b/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return {query: normalized, filters};
}

function collectionFor(item: ScreenshotItem, collections: readonly SearchableCollection[]) {
  return collections.find(collection => collection.id === item.collectionId);
}

export function searchScreenshots(
  items: readonly ScreenshotItem[],
  collections: readonly SearchableCollection[],
  query: string,
  filters: SearchFilters = {},
): ScreenshotItem[] {
  const parsed = parseNaturalQuery(query);
  const definedFilters = Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value !== undefined),
  ) as SearchFilters;
  const active = {...parsed.filters, ...definedFilters};
  const tokens = normalizeSearchText(parsed.query).split(' ').filter(Boolean);
  return items
    .filter(item => (!active.collectionId || item.collectionId === active.collectionId)
      && (!active.noCollection || !item.collectionId)
      && (!active.source || item.source === active.source)
      && (!active.status || item.status === active.status)
      && (!active.favorite || item.isFavorite)
      && (!active.tag || item.tags.some(tag => normalizeSearchText(tag) === normalizeSearchText(active.tag || '')))
      && (!active.primaryCategory || item.primaryCategory === active.primaryCategory)
      && (!active.secondaryCategory || item.secondaryCategory === active.secondaryCategory)
      && (!active.itemType || item.itemType === active.itemType)
      && (!active.dateFrom || item.createdAt >= active.dateFrom)
      && (!active.dateTo || item.createdAt <= active.dateTo))
    .map(item => {
      const collection = collectionFor(item, collections);
      const fields: Array<[string, number]> = [
        [item.title, 7], [item.tags.join(' '), 5], [collection?.name || '', 6],
        [(collection?.keywords || []).join(' '), 4], [(collection?.aliases || []).join(' '), 3],
        [item.userNote || '', 3], [item.savedReason || '', 3], [item.suggestedAction || '', 3],
        [item.summary || '', 2], [item.extractedText || '', 2], [item.detectedPlace || '', 3],
        [item.detectedProduct || '', 3], [item.detectedEvent || '', 3], [item.detectedDate || '', 2],
        [item.detectedPrice || '', 2], [item.sourceUrl || '', 2], [item.sharedText || '', 2],
        [item.sourceAccount || '', 1], [item.source || '', 2],
        [item.primaryCategory || '', 4], [item.secondaryCategory || '', 4], [item.itemType || '', 5],
        [item.attributes?.brand || '', 4], [item.attributes?.color || '', 4],
        [item.attributes?.style || '', 3], [item.attributes?.material || '', 3],
      ];
      const score = tokens.reduce((sum, token) => sum + fields.reduce((fieldScore, [value, weight]) => fieldScore + (normalizeSearchText(value).includes(token) ? weight : 0), 0), 0);
      return {item, score};
    })
    .filter(row => !tokens.length || row.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(row => row.item);
}

export function searchCollections(collections: readonly Collection[], query: string): Collection[] {
  const tokens = normalizeSearchText(query).split(' ').filter(Boolean);
  if (!tokens.length) return [];
  return collections.filter(collection => {
    const haystack = normalizeSearchText([collection.name, ...(collection.aliases || []), ...(collection.keywords || [])].join(' '));
    return tokens.every(token => haystack.includes(token));
  }).sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || a.name.localeCompare(b.name));
}
