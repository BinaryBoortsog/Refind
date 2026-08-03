jest.mock('expo-file-system', () => ({
  documentDirectory: 'file:///data/user/0/com.anonymous.refind/files/',
  getInfoAsync: jest.fn(async () => ({exists: true, md5: 'abc123', size: 2048})),
  makeDirectoryAsync: jest.fn(async () => undefined),
  copyAsync: jest.fn(async () => undefined),
}));

import {importScreenshots} from '@/services/importScreenshots';
import {screenshotAnalyzer} from '@/services/analysis/mockAnalyzer';
import type {ScreenshotAnalyzer} from '@/types';

const input = {
  uri: 'file:///private/staging/Screenshot_20260801.png',
  origin: 'automatic' as const,
  fileName: 'Screenshot_20260801.png',
  mimeType: 'image/png',
  assetId: '101',
  autoImportToken: 'ms-version-101',
};

describe('screenshot importer analysis fallback', () => {
  afterEach(() => jest.restoreAllMocks());

  test('remote analysis failure uses the local analyzer and still saves to Inbox', async () => {
    const local = jest.spyOn(screenshotAnalyzer, 'analyze').mockResolvedValue({
      suggestedTitle: 'Local suggestion',
      extractedText: '',
      suggestedTags: [],
      suggestedSource: 'unknown',
      confidence: 0.5,
    });
    const remote: ScreenshotAnalyzer = {analyze: jest.fn(async () => { throw new Error('Cloud unavailable'); })};

    const result = await importScreenshots([input], [], {analyzer: remote});

    expect(local).toHaveBeenCalledTimes(1);
    expect(result.analysisFallbacks).toEqual(['Cloud unavailable']);
    expect(result.imported[0]).toEqual(expect.objectContaining({title: 'Local suggestion', status: 'inbox', importOrigin: 'automatic'}));
  });

  test('cloud and local analyzer failure uses static metadata and still saves', async () => {
    jest.spyOn(screenshotAnalyzer, 'analyze').mockRejectedValue(new Error('Local unavailable'));
    const remote: ScreenshotAnalyzer = {analyze: jest.fn(async () => { throw new Error('Cloud unavailable'); })};

    const result = await importScreenshots([input], [], {analyzer: remote});

    expect(result.failures).toEqual([]);
    expect(result.imported[0]).toEqual(expect.objectContaining({title: 'Screenshot to review', status: 'inbox'}));
  });
});
