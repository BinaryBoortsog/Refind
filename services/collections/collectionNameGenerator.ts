import {areCollectionNamesSimilar, tokenSetSimilarity} from './collectionSimilarity';
import type {FeatureField} from './featureExtractor';

export type RankedCollectionKeyword = {
  token: string;
  display: string;
  score: number;
  fields: FeatureField[];
  generated?: boolean;
};

export type NamingFeedback = {
  decision: string;
  proposedName?: string;
  finalCollectionName?: string;
  evidenceKeywords?: readonly string[];
  createdAt: string;
};

const TRAVEL_CONTEXT = new Set([
  'booking', 'flight', 'hotel', 'itinerary', 'journey', 'pass', 'rail', 'railway',
  'train', 'travel', 'trip', '여행', '항공', '호텔', '숙소', '예약', '기차', '패스',
]);
const FOOD_CONTEXT = new Set([
  'brunch', 'cafe', 'coffee', 'food', 'menu', 'recipe', 'restaurant', 'taste', 'try',
  '가게', '카페', '커피', '맛집', '메뉴', '식당', '요리', '음식', '추천',
]);
const LEARNING_CONTEXT = new Set([
  'course', 'docs', 'documentation', 'example', 'learn', 'learning', 'lesson', 'study',
  'tutorial', '강의', '공부', '문서', '배우기', '예제', '학습',
]);
const PRODUCT_CONTEXT = new Set([
  'buy', 'compare', 'comparison', 'price', 'product', 'review', 'shopping',
  '가격', '구매', '비교', '상품', '제품', '쇼핑', '리뷰',
]);
const EVENT_CONTEXT = new Set([
  'concert', 'event', 'festival', 'show', 'ticket', 'tour',
  '공연', '이벤트', '축제', '콘서트', '티켓',
]);
const NON_SUBJECT_WORDS = new Set([
  ...TRAVEL_CONTEXT,
  ...FOOD_CONTEXT,
  ...LEARNING_CONTEXT,
  ...PRODUCT_CONTEXT,
  ...EVENT_CONTEXT,
  'idea', 'ideas', 'recommendation', 'recommendations',
]);
const WEAK_NAME_WORDS = new Set([
  'general', 'misc', 'miscellaneous', 'other', 'saved', 'thing', 'things',
  'topic', 'unknown', '기타', '일반',
]);

function hasAny(tokens: ReadonlySet<string>, candidates: ReadonlySet<string>): boolean {
  for (const candidate of candidates) if (tokens.has(candidate)) return true;
  return false;
}

function isHangul(value: string): boolean {
  return /\p{Script=Hangul}/u.test(value);
}

function cleanDisplay(keyword: RankedCollectionKeyword): string {
  const trimmed = keyword.display.trim().replace(/[_-]+/g, ' ');
  if (!trimmed) return keyword.token;
  if (keyword.token === 'react') return 'React';
  if (keyword.token === 'native') return 'Native';
  if (keyword.token === 'typescript') return 'TypeScript';
  if (keyword.token === 'javascript') return 'JavaScript';
  if (keyword.token === 'expo') return 'Expo';
  if (keyword.token === 'iphone') return 'iPhone';
  if (keyword.token === 'japan') return 'Japan';
  return trimmed;
}

function subjectKeywords(keywords: readonly RankedCollectionKeyword[], max = 2): RankedCollectionKeyword[] {
  return keywords.filter(keyword => {
    if (keyword.generated || /^\d+(?:[.,]\d+)?$/.test(keyword.token)) return false;
    if (NON_SUBJECT_WORDS.has(keyword.token) || WEAK_NAME_WORDS.has(keyword.token)) return false;
    return keyword.fields.some(field => !['source', 'url', 'date', 'price', 'filename'].includes(field));
  }).slice(0, max);
}

function limitNameWords(value: string): string {
  return value.trim().replace(/\s+/g, ' ').split(' ').slice(0, 4).join(' ');
}

function appendKoreanSuffix(subject: string, suffix: string): string {
  const compactSubject = subject.replace(/\s+/gu, '');
  const compactSuffix = suffix.replace(/\s+/gu, '');
  if (compactSubject.endsWith(compactSuffix)) {
    const prefix = compactSubject.slice(0, -compactSuffix.length);
    return prefix ? `${prefix} ${suffix}` : suffix;
  }
  if (compactSubject.includes(compactSuffix)) return subject;
  return `${subject} ${suffix}`;
}

/** Returns undefined rather than emitting a vague collection name. */
export function generateCollectionName(keywords: readonly RankedCollectionKeyword[]): string | undefined {
  const usable = keywords.filter(keyword => !WEAK_NAME_WORDS.has(keyword.token));
  if (!usable.length) return undefined;
  const tokens = new Set(usable.map(keyword => keyword.token));
  const subjects = subjectKeywords(usable);

  const hasTravel = hasAny(tokens, TRAVEL_CONTEXT);
  const hasFood = hasAny(tokens, FOOD_CONTEXT);
  const hasLearning = hasAny(tokens, LEARNING_CONTEXT);
  const hasProduct = hasAny(tokens, PRODUCT_CONTEXT);
  const hasEvent = hasAny(tokens, EVENT_CONTEXT);

  if (tokens.has('react') && tokens.has('native')) return 'React Native learning';

  const subject = subjects[0] ? cleanDisplay(subjects[0]) : undefined;
  const secondSubject = subjects[1] ? cleanDisplay(subjects[1]) : undefined;
  const koreanSubject = subject ? isHangul(subject) : false;

  if (hasFood) {
    if (subject) {
      const koreanFoodSuffix = tokens.has('카페') && !tokens.has('맛집') ? '카페' : '맛집';
      return limitNameWords(koreanSubject ? appendKoreanSuffix(subject, koreanFoodSuffix) : `${subject} places to try`);
    }
    return isHangul(usable[0].display) ? '맛집 모음' : 'Places to try';
  }
  if (hasTravel) {
    if (subject) return limitNameWords(koreanSubject ? appendKoreanSuffix(subject, '여행') : `${subject} trip`);
    return isHangul(usable[0].display) ? '여행 계획' : 'Travel plans';
  }
  if (hasLearning) {
    if (subject) {
      const topic = secondSubject ? `${subject} ${secondSubject}` : subject;
      return limitNameWords(koreanSubject ? appendKoreanSuffix(topic, '공부') : `${topic} learning`);
    }
    return isHangul(usable[0].display) ? '공부 자료' : 'Learning resources';
  }
  if (hasProduct) {
    if (subject) return limitNameWords(koreanSubject ? appendKoreanSuffix(subject, '가격 비교') : `${subject} comparison`);
    return isHangul(usable[0].display) ? '제품 비교' : 'Products to compare';
  }
  if (hasEvent) {
    if (subject) return limitNameWords(koreanSubject ? appendKoreanSuffix(subject, '공연') : `${subject} events`);
    return isHangul(usable[0].display) ? '예정 공연' : 'Upcoming events';
  }

  if (!subject) return undefined;
  const fallback = secondSubject ? `${subject} ${secondSubject}` : subject;
  return limitNameWords(fallback);
}

/**
 * A rename is a local wording preference, not an opaque profile. Reuse it only
 * when the original proposed name is similar or its recorded evidence overlaps
 * the current theme.
 */
export function preferredRenamedCollectionName(
  generatedName: string,
  keywords: readonly RankedCollectionKeyword[],
  feedback: readonly NamingFeedback[],
): string | undefined {
  const keywordTokens = keywords.map(keyword => keyword.token);
  const newestFirst = [...feedback]
    .filter(item => item.decision === 'renamed' && item.finalCollectionName?.trim())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt, 'en'));

  for (const item of newestFirst) {
    const nameMatches = item.proposedName
      ? areCollectionNamesSimilar(generatedName, item.proposedName, 0.68)
      : false;
    const evidenceMatches = item.evidenceKeywords?.length
      ? tokenSetSimilarity(keywordTokens, item.evidenceKeywords) >= 0.30
      : false;
    if (nameMatches || evidenceMatches) return item.finalCollectionName!.trim();
  }

  return undefined;
}
