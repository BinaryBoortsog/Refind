jest.mock('expo-file-system', () => ({
  EncodingType: {Base64: 'base64'},
  readAsStringAsync: jest.fn(async () => ''),
}));

jest.mock('@/services/supabase', () => ({
  getAnonymousAccessToken: jest.fn(async () => 'test-access-token'),
}));

import {CloudAnalysisError, mimeTypeForCloudAnalysis, validateRemoteAnalysisResult} from '@/services/analysis/remoteAnalyzer';

const validResult = {
  suggestedTitle: 'Tokyo hotel',
  extractedText: 'Booking details',
  suggestedTags: ['travel', 'travel'],
  suggestedSource: 'browser',
  confidence: 1.4,
  detectedPlace: 'Tokyo',
};

describe('remote screenshot analysis validation', () => {
  test('uses declared Android share MIME type for content URIs without extensions', () => {
    expect(mimeTypeForCloudAnalysis('content://com.android.providers.media/123', 'image/png')).toBe('image/png');
    expect(mimeTypeForCloudAnalysis('content://share/456', 'image/jpg')).toBe('image/jpeg');
  });

  test('sanitizes a valid provider response before it reaches persisted UI state', () => {
    expect(validateRemoteAnalysisResult(validResult)).toEqual(expect.objectContaining({
      suggestedTitle: 'Tokyo hotel',
      suggestedTags: ['travel'],
      suggestedSource: 'browser',
      confidence: 1,
      detectedPlace: 'Tokyo',
    }));
  });

  test.each([
    null,
    {...validResult, suggestedTitle: {text: 'unsafe'}},
    {...validResult, suggestedTags: ['travel', 7]},
    {...validResult, suggestedSource: 'made-up-source'},
    {...validResult, confidence: Number.NaN},
  ])('rejects malformed analysis data so the importer can use local fallback', value => {
    expect(() => validateRemoteAnalysisResult(value)).toThrow(CloudAnalysisError);
  });
});
