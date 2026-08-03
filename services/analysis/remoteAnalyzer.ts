import * as FileSystem from 'expo-file-system';
import {ScreenshotAnalysisContext, ScreenshotAnalysisResult, ScreenshotAnalyzer, ScreenshotSource} from '@/types';
import {getAnonymousAccessToken} from '@/services/supabase';

const endpoint = process.env.EXPO_PUBLIC_SUPABASE_URL ? `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/analyze` : undefined;
export const remoteAnalysisConfigured = Boolean(endpoint);

export class CloudAnalysisError extends Error {
  constructor(message: string, readonly status?: number) { super(message); this.name = 'CloudAnalysisError'; }
}

const screenshotSources = new Set<ScreenshotSource>(['instagram', 'tiktok', 'youtube', 'browser', 'messages', 'maps', 'shopping', 'unknown', 'other']);

export function validateRemoteAnalysisResult(value: unknown): ScreenshotAnalysisResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new CloudAnalysisError('Cloud analysis returned an invalid response. Local suggestions were used.');
  }
  const result = value as Record<string, unknown>;
  if (typeof result.suggestedTitle !== 'string'
    || typeof result.extractedText !== 'string'
    || !Array.isArray(result.suggestedTags)
    || !result.suggestedTags.every(tag => typeof tag === 'string')
    || typeof result.suggestedSource !== 'string'
    || !screenshotSources.has(result.suggestedSource as ScreenshotSource)
    || typeof result.confidence !== 'number'
    || !Number.isFinite(result.confidence)) {
    throw new CloudAnalysisError('Cloud analysis returned unusable details. Local suggestions were used.');
  }
  const optionalString = (key: string, maximumLength: number) => typeof result[key] === 'string'
    ? (result[key] as string).trim().slice(0, maximumLength) || undefined
    : undefined;
  return {
    suggestedTitle: result.suggestedTitle.trim().slice(0, 160) || 'Screenshot to review',
    extractedText: result.extractedText.slice(0, 50_000),
    summary: optionalString('summary', 1_500),
    suggestedCollectionName: optionalString('suggestedCollectionName', 60),
    suggestedTags: Array.from(new Set((result.suggestedTags as string[]).map(tag => tag.trim().slice(0, 40)).filter(Boolean))).slice(0, 12),
    suggestedSource: result.suggestedSource as ScreenshotSource,
    suggestedAction: optionalString('suggestedAction', 500),
    detectedDate: optionalString('detectedDate', 120),
    detectedPlace: optionalString('detectedPlace', 240),
    detectedProduct: optionalString('detectedProduct', 240),
    detectedEvent: optionalString('detectedEvent', 240),
    detectedPrice: optionalString('detectedPrice', 120),
    confidence: Math.max(0, Math.min(1, result.confidence)),
  };
}

export function mimeTypeForCloudAnalysis(uri: string, declaredMimeType?: string) {
  const declared = declaredMimeType?.toLocaleLowerCase().split(';', 1)[0].trim();
  if (declared && /^image\/(png|jpe?g|webp)$/.test(declared)) return declared === 'image/jpg' ? 'image/jpeg' : declared;
  if (declared && declared !== 'image/*') throw new CloudAnalysisError('Cloud analysis supports JPEG, PNG, and WebP screenshots.');
  const path = uri.toLowerCase().split(/[?#]/)[0];
  if (path.endsWith('.png')) return 'image/png';
  if (path.endsWith('.webp')) return 'image/webp';
  if (path.endsWith('.jpg') || path.endsWith('.jpeg')) return 'image/jpeg';
  throw new CloudAnalysisError('Cloud analysis supports JPEG, PNG, and WebP screenshots.');
}

function statusMessage(status: number, serverMessage?: string) {
  if (status === 401) return 'Supabase sign-in was rejected. Check Anonymous Sign-Ins and redeploy the function.';
  if (status === 413) return 'This screenshot is larger than the 10 MB cloud-analysis limit.';
  if (status === 415) return 'Cloud analysis supports JPEG, PNG, and WebP screenshots.';
  if (status === 429) return 'The free analysis model is busy or rate-limited. Try again shortly.';
  return serverMessage || 'The cloud analysis provider failed. Local suggestions were used.';
}

export class RemoteScreenshotAnalyzer implements ScreenshotAnalyzer {
  async analyze(imageUri: string, context?: ScreenshotAnalysisContext): Promise<ScreenshotAnalysisResult> {
    if (!endpoint) throw new CloudAnalysisError('Cloud analysis endpoint is not configured.');
    const mimeType = mimeTypeForCloudAnalysis(context?.fileName || imageUri, context?.mimeType);
    const base64 = await FileSystem.readAsStringAsync(imageUri, {encoding: FileSystem.EncodingType.Base64});
    let accessToken: string;
    try { accessToken = await getAnonymousAccessToken(); }
    catch (error) { throw new CloudAnalysisError(error instanceof Error ? error.message : 'Supabase anonymous sign-in failed.'); }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}`},
        body: JSON.stringify({imageBase64: base64, mimeType}),
        signal: controller.signal,
      });
      if (!response.ok) {
        let serverMessage: string | undefined;
        try { serverMessage = (await response.json() as {error?: string}).error; } catch {}
        throw new CloudAnalysisError(statusMessage(response.status, serverMessage), response.status);
      }
      return validateRemoteAnalysisResult(await response.json());
    } catch (error) {
      if (error instanceof CloudAnalysisError) throw error;
      if (error instanceof Error && error.name === 'AbortError') throw new CloudAnalysisError('Cloud analysis timed out. Local suggestions were used.');
      throw new CloudAnalysisError('Could not reach cloud analysis. Check your connection and try again.');
    } finally {
      clearTimeout(timeout);
    }
  }
}

export const remoteScreenshotAnalyzer = new RemoteScreenshotAnalyzer();
