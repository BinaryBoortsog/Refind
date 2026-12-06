const mockRecognizeText = jest.fn<Promise<string>, [string]>();

jest.mock('react-native', () => ({
  Platform: {OS: 'android'},
}));

jest.mock('@/modules/refind-screenshot-monitor', () => ({
  __esModule: true,
  default: {
    recognizeText: (uri: string) => mockRecognizeText(uri),
  },
}));

import {recognizeTextOnDevice} from '@/services/analysis/onDeviceOcr';
import {LocalFallbackScreenshotAnalyzer} from '@/services/analysis/mockAnalyzer';

describe('on-device OCR and local analyzer', () => {
  beforeEach(() => {
    mockRecognizeText.mockReset();
  });

  test('recognizeTextOnDevice trims native OCR output and swallows errors', async () => {
    mockRecognizeText.mockResolvedValueOnce('  Hello ReFind  \n');
    await expect(recognizeTextOnDevice('file:///shot.png')).resolves.toBe('Hello ReFind');

    mockRecognizeText.mockRejectedValueOnce(new Error('OCR unavailable'));
    await expect(recognizeTextOnDevice('file:///shot.png')).resolves.toBe('');
  });

  test('LocalFallbackScreenshotAnalyzer extracts title, price, date, and tags from mixed Korean/English OCR text', async () => {
    mockRecognizeText.mockResolvedValueOnce([
      '11:24',
      '5G',
      '100%',
      'Starbucks Gangnam',
      '아메리카노',
      '4,500원',
      '2026-12-05',
      '영수증 결제완료',
    ].join('\n'));

    const analyzer = new LocalFallbackScreenshotAnalyzer();
    const result = await analyzer.analyze('file:///private/shot_1.png');

    expect(result.suggestedTitle).toBe('Starbucks Gangnam');
    expect(result.extractedText).toContain('Starbucks Gangnam');
    expect(result.detectedPrice).toBe('4,500원');
    expect(result.detectedDate).toBe('2026-12-05');
    expect(result.suggestedTags).toEqual(expect.arrayContaining(['receipts', 'price']));
    expect(result.confidence).toBeGreaterThan(0.5);
  });

  test('LocalFallbackScreenshotAnalyzer detects source from OCR URLs', async () => {
    mockRecognizeText.mockResolvedValueOnce('https://www.coupang.com/vp/products/123\nRunning Shoes\n$89.99');

    const analyzer = new LocalFallbackScreenshotAnalyzer();
    const result = await analyzer.analyze('file:///private/shot_2.png');

    expect(result.suggestedSource).toBe('shopping');
    expect(result.detectedPrice).toBe('$89.99');
    expect(result.suggestedTags).toContain('shopping');
  });

  test('LocalFallbackScreenshotAnalyzer falls back to filename heuristics when OCR returns empty', async () => {
    mockRecognizeText.mockResolvedValueOnce('');

    const analyzer = new LocalFallbackScreenshotAnalyzer();
    const result = await analyzer.analyze('file:///private/tokyo_trip.png');

    expect(result.extractedText).toBe('');
    expect(result.suggestedTitle).toBe('Japan screenshot');
    expect(result.suggestedTags).toEqual(['japan', 'travel']);
    expect(result.confidence).toBe(0);
  });
});
