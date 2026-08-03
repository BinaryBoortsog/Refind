import {ScreenshotAnalysisContext, ScreenshotAnalyzer, ScreenshotAnalysisResult} from '@/types';

// This lightweight fallback intentionally does not claim to read image
// contents. It only derives conservative hints from filenames/URIs so saving
// remains reliable when cloud OCR is unavailable.
const rules: [RegExp, Partial<ScreenshotAnalysisResult>][] = [
  [/restaurant|food|cafe|dining|맛집|카페/i, {suggestedTitle: 'Place to review', suggestedCollectionName: 'Places to try', suggestedTags: ['places'], suggestedAction: 'Review this place'}],
  [/shoe|shop|product|sale|price|가격|상품/i, {suggestedTitle: 'Product to review', suggestedCollectionName: 'Products to compare', suggestedTags: ['products'], suggestedAction: 'Compare details'}],
  [/japan|tokyo|kyoto|일본|도쿄|교토/i, {suggestedTitle: 'Japan screenshot', suggestedCollectionName: 'Japan trip', suggestedTags: ['japan', 'travel'], suggestedAction: 'Review for trip planning'}],
  [/react[ _-]?native|typescript|expo|code|tutorial|공부/i, {suggestedTitle: 'Learning screenshot', suggestedCollectionName: 'React Native learning', suggestedTags: ['learning'], suggestedAction: 'Review this resource'}],
];

export class LocalFallbackScreenshotAnalyzer implements ScreenshotAnalyzer {
  async analyze(uri: string, _context?: ScreenshotAnalysisContext): Promise<ScreenshotAnalysisResult> {
    const match = rules.find(([pattern]) => pattern.test(uri))?.[1] || {};
    return {
      suggestedTitle: 'Screenshot to review',
      extractedText: '',
      summary: 'Saved locally. Open the screenshot to add details.',
      suggestedTags: [],
      suggestedSource: 'unknown',
      confidence: 0,
      ...match,
    };
  }
}

// Keep the established export name so import/share/automatic flows and older
// integrations continue to work during the Smart Collections migration.
export const screenshotAnalyzer = new LocalFallbackScreenshotAnalyzer();
