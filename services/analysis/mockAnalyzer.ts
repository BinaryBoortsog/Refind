import {ScreenshotAnalysisContext, ScreenshotAnalyzer, ScreenshotAnalysisResult, ScreenshotSource} from '@/types';
import {recognizeTextOnDevice} from '@/services/analysis/onDeviceOcr';

const MAX_EXTRACTED_TEXT = 50_000;

const rules: [RegExp, Partial<ScreenshotAnalysisResult>][] = [
  [/receipt|invoice|payment|paid|subtotal|total due|영수증|결제|카드승인/i, {suggestedTitle: 'Receipt to review', suggestedFolderId: 'folder-receipts', suggestedCollectionName: 'Receipts', suggestedTags: ['receipts'], suggestedAction: 'Review receipt or expense'}],
  [/boarding pass|reservation|booking|flight|ticket|check-in|예약|예매|항공권|승차권/i, {suggestedTitle: 'Ticket to review', suggestedFolderId: 'folder-tickets', suggestedCollectionName: 'Tickets', suggestedTags: ['tickets'], suggestedAction: 'Check date and details'}],
  [/restaurant|food|cafe|dining|menu|맛집|카페|식당|메뉴/i, {suggestedTitle: 'Place to review', suggestedFolderId: 'folder-places', suggestedCollectionName: 'Places', suggestedTags: ['places'], suggestedAction: 'Review this place'}],
  [/shoe|shop|product|sale|price|cart|checkout|가격|상품|쇼핑|장바구니/i, {suggestedTitle: 'Product to review', suggestedFolderId: 'folder-shopping', suggestedCollectionName: 'Shopping', suggestedTags: ['shopping'], suggestedAction: 'Compare details'}],
  [/japan|tokyo|kyoto|osaka|일본|도쿄|교토|오사카/i, {suggestedTitle: 'Japan screenshot', suggestedFolderId: 'folder-places', suggestedCollectionName: 'Places', suggestedTags: ['japan', 'travel'], suggestedAction: 'Review for trip planning'}],
  [/react[ _-]?native|typescript|expo|code|tutorial|github|공부|개발/i, {suggestedTitle: 'Note to review', suggestedFolderId: 'folder-notes', suggestedCollectionName: 'Notes', suggestedTags: ['notes'], suggestedAction: 'Review this note'}],
];

const statusBarNoise = /^(?:\d{1,2}:\d{2}(?:\s?[AP]M)?|\d{1,3}%|5G|4G|LTE|Wi-?Fi|AM|PM|KT|SKT|LG\s?U\+?|[^\p{L}\p{N}]+)$/iu;

function pickTitleFromOcr(text: string): string | undefined {
  const lines = text
    .split(/\r?\n/)
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(line => line.length >= 3 && !statusBarNoise.test(line));
  if (!lines.length) return undefined;
  const first = lines[0];
  if (first.length >= 12 || lines.length === 1) return first.slice(0, 80);
  return `${first} · ${lines[1]}`.slice(0, 80);
}

function detectSource(searchable: string): ScreenshotSource {
  if (/instagram\.com|instagram/i.test(searchable)) return 'instagram';
  if (/tiktok\.com|tiktok/i.test(searchable)) return 'tiktok';
  if (/youtube\.com|youtu\.be|youtube/i.test(searchable)) return 'youtube';
  if (/maps\.google|naver\.me|kakaomap|네이버\s?지도|카카오맵/i.test(searchable)) return 'maps';
  if (/coupang|amazon|gmarket|11st|무신사|add to cart|장바구니/i.test(searchable)) return 'shopping';
  if (/kakaotalk|whatsapp|imessage|카카오톡/i.test(searchable)) return 'messages';
  if (/https?:\/\//i.test(searchable)) return 'browser';
  return 'unknown';
}

function detectPrice(text: string): string | undefined {
  const match = text.match(/(?:[$€£¥₩]\s?\d[\d,]*(?:\.\d{1,2})?|\d[\d,]*(?:\.\d{1,2})?\s?(?:원|KRW|USD))/i);
  return match?.[0]?.trim();
}

function detectDate(text: string): string | undefined {
  const match = text.match(/(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{4}년\s?\d{1,2}월\s?\d{1,2}일|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:,\s*\d{4})?)/i);
  return match?.[0]?.trim();
}

function summarizeOcr(text: string): string {
  const compact = text.replace(/\s+/g, ' ').trim();
  return compact.length > 140 ? `${compact.slice(0, 137)}...` : compact;
}

/**
 * Local-first screenshot analyzer. Runs on-device ML Kit OCR when available and
 * extracts text, links, prices, dates, and folder hints completely offline.
 */
export class LocalFallbackScreenshotAnalyzer implements ScreenshotAnalyzer {
  async analyze(uri: string, context?: ScreenshotAnalysisContext): Promise<ScreenshotAnalysisResult> {
    const rawOcr = await recognizeTextOnDevice(uri);
    const extractedText = rawOcr.slice(0, MAX_EXTRACTED_TEXT);
    const searchable = [uri, context?.fileName, extractedText].filter(Boolean).join('\n');

    const matchedRules = rules.filter(([pattern]) => pattern.test(searchable)).map(([, result]) => result);
    const primaryMatch = matchedRules[0] || {};
    const mergedTags = Array.from(new Set(matchedRules.flatMap(match => match.suggestedTags ?? []))).slice(0, 6);

    if (!extractedText) {
      return {
        suggestedTitle: primaryMatch.suggestedTitle ?? 'Screenshot to review',
        extractedText: '',
        summary: 'Saved locally. Open the screenshot to add details.',
        suggestedTags: mergedTags,
        suggestedFolderId: primaryMatch.suggestedFolderId,
        suggestedCollectionName: primaryMatch.suggestedCollectionName,
        suggestedAction: primaryMatch.suggestedAction,
        suggestedSource: 'unknown',
        confidence: 0,
      };
    }

    const ocrTitle = pickTitleFromOcr(extractedText);
    const detectedPrice = detectPrice(extractedText);
    const detectedDate = detectDate(extractedText);
    if (detectedPrice && !mergedTags.includes('price') && mergedTags.length < 6) mergedTags.push('price');

    const hasLink = /(?:https?:\/\/|www\.)[^\s<>'")\]]+/i.test(extractedText);
    const fallbackFolderId = primaryMatch.suggestedFolderId ?? (hasLink ? 'folder-links' : undefined);
    const fallbackCollectionName = primaryMatch.suggestedCollectionName ?? (hasLink ? 'Links' : undefined);

    return {
      suggestedTitle: ocrTitle ?? primaryMatch.suggestedTitle ?? 'Screenshot to review',
      extractedText,
      summary: summarizeOcr(extractedText),
      suggestedTags: mergedTags,
      suggestedFolderId: fallbackFolderId,
      suggestedCollectionName: fallbackCollectionName,
      suggestedAction: primaryMatch.suggestedAction,
      suggestedSource: detectSource(searchable),
      detectedPrice,
      detectedDate,
      confidence: 0.65,
    };
  }
}

export const screenshotAnalyzer = new LocalFallbackScreenshotAnalyzer();
