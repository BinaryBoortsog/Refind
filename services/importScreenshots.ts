import * as FileSystem from 'expo-file-system';
import {ScreenshotAnalysisResult, ScreenshotAnalyzer, ScreenshotImportOrigin, ScreenshotItem} from '@/types';
import {screenshotAnalyzer} from '@/services/analysis/mockAnalyzer';

export interface ScreenshotImportInput { uri:string; origin:ScreenshotImportOrigin; fileName?:string; mimeType?:string; fileSize?:number; width?:number; height?:number; assetId?:string|null; sharedText?:string; sourceUrl?:string; autoImportToken?:string; }
export type DuplicateStrategy = 'skip'|'import-anyway';
export type ScreenshotImportFailure = {input:ScreenshotImportInput;reason:'invalid'|'unsupported'|'copy-failed'};
export interface ScreenshotImportResult {imported:ScreenshotItem[];duplicates:ScreenshotImportInput[];failures:ScreenshotImportFailure[];analysisFallbacks:string[]}
const imageExtension=/\.(avif|bmp|gif|heic|heif|jpe?g|png|webp)(?:$|[?#])/i;
const validHttpUrl=(value?:string)=>{if(!value)return undefined;try{const url=new URL(value.trim());return /^https?:$/.test(url.protocol)?url.toString():undefined}catch{return undefined}};
export const sourceUrlFromText=(value?:string)=>{const match=value?.match(/https?:\/\/[^\s<>'"]+/i)?.[0];return validHttpUrl(match)};
const imageInput=(input:ScreenshotImportInput)=>Boolean(input.uri&&(input.mimeType?.startsWith('image/')||imageExtension.test(input.fileName||input.uri)));
const safeExtension=(input:ScreenshotImportInput)=>{const match=(input.fileName||input.uri).match(/\.(png|jpe?g|webp|heic|heif|gif)(?:$|[?#])/i);if(match)return `.${match[1].toLowerCase()}`;return input.mimeType==='image/png'?'.png':input.mimeType==='image/webp'?'.webp':input.mimeType==='image/heic'?'.heic':input.mimeType==='image/heif'?'.heif':input.mimeType==='image/gif'?'.gif':'.jpg'};
const fallbackAnalysis:ScreenshotAnalysisResult={suggestedTitle:'Screenshot to review',extractedText:'',summary:'A shared screenshot waiting to be organized.',suggestedTags:[],suggestedSource:'unknown',suggestedAction:'Review and decide next step',confidence:0};
export async function fingerprintFor(input:ScreenshotImportInput):Promise<string>{try{const info=await FileSystem.getInfoAsync(input.uri,{md5:true});if(info.exists&&'md5' in info&&info.md5)return `md5:${info.md5}`;if(info.exists&&'size' in info&&info.size!=null)return `size:${info.size}:${input.assetId||input.uri}`}catch{}return `uri:${input.assetId||input.uri}`}
async function persistImage(input:ScreenshotImportInput,fingerprint:string){if(!FileSystem.documentDirectory)throw new Error('No persistent document directory');const directory=`${FileSystem.documentDirectory}refind/screenshots/`;await FileSystem.makeDirectoryAsync(directory,{intermediates:true});const name=`${fingerprint.replace(/[^a-z0-9]/gi,'').slice(0,32)||Date.now()}-${Date.now()}${safeExtension(input)}`;const destination=`${directory}${name}`;await FileSystem.copyAsync({from:input.uri,to:destination});return destination}
export async function importScreenshots(
  inputs: ScreenshotImportInput[],
  existing: ScreenshotItem[],
  options: {duplicateStrategy?: DuplicateStrategy; analyzer?: ScreenshotAnalyzer; analyses?: Map<string, ScreenshotAnalysisResult>} = {},
): Promise<ScreenshotImportResult> {
  const imported: ScreenshotItem[] = [];
  const duplicates: ScreenshotImportInput[] = [];
  const failures: ScreenshotImportFailure[] = [];
  const analysisFallbacks: string[] = [];
  const known = new Set(existing.map(item => item.fingerprint).filter(Boolean));
  for (const input of inputs) {
    if (!input.uri) { failures.push({input, reason: 'invalid'}); continue; }
    if (!imageInput(input)) { failures.push({input, reason: 'unsupported'}); continue; }
    const fingerprint = await fingerprintFor(input);
    if (known.has(fingerprint) && options.duplicateStrategy !== 'import-anyway') { duplicates.push(input); continue; }
    try {
      const imageUri = await persistImage(input, fingerprint);
      let analysis = options.analyses?.get(input.uri) ?? fallbackAnalysis;
      if (!options.analyses?.has(input.uri)) {
        try {
          analysis = await (options.analyzer || screenshotAnalyzer).analyze(imageUri, {mimeType: input.mimeType, fileName: input.fileName});
        } catch (error) {
          analysisFallbacks.push(error instanceof Error ? error.message : 'Cloud analysis failed.');
          if (options.analyzer) {
            try { analysis = await screenshotAnalyzer.analyze(imageUri, {mimeType: input.mimeType, fileName: input.fileName}); } catch { analysis = fallbackAnalysis; }
          }
        }
      }
      const now = new Date().toISOString();
      const sharedUrl = validHttpUrl(input.sourceUrl) || sourceUrlFromText(input.sharedText);
      imported.push({
        id: `shot-${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${imported.length}`,
        imageUri,
        title: analysis.suggestedTitle,
        extractedText: analysis.extractedText,
        summary: analysis.summary,
        tags: analysis.suggestedTags,
        source: analysis.suggestedSource,
        sourceUrl: sharedUrl,
        sharedText: sharedUrl ? undefined : input.sharedText,
        suggestedAction: analysis.suggestedAction,
        detectedDate: analysis.detectedDate,
        detectedPlace: analysis.detectedPlace,
        detectedProduct: analysis.detectedProduct,
        detectedEvent: analysis.detectedEvent,
        detectedPrice: analysis.detectedPrice,
        status: 'inbox',
        isFavorite: false,
        createdAt: now,
        updatedAt: now,
        confidence: analysis.confidence,
        isReviewed: false,
        importOrigin: input.origin,
        fingerprint,
        autoImportToken: input.autoImportToken,
        mediaStoreId: input.origin === 'automatic' ? input.assetId || undefined : undefined,
        fileName: input.fileName,
        primaryCategory: (analysis.classificationConfidence ?? 0) >= 0.55 ? analysis.primaryCategory : 'Other',
        secondaryCategory: (analysis.classificationConfidence ?? 0) >= 0.55 ? analysis.secondaryCategory : 'Other',
        itemType: (analysis.classificationConfidence ?? 0) >= 0.55 ? analysis.itemType : 'Other',
        classificationConfidence: analysis.classificationConfidence,
        attributes: (analysis.classificationConfidence ?? 0) >= 0.55 ? analysis.attributes : undefined,
        classificationSource: (analysis.classificationConfidence ?? 0) >= 0.55 && analysis.primaryCategory && analysis.primaryCategory !== 'Other' ? 'ai' : undefined,
      });
      known.add(fingerprint);
    } catch {
      failures.push({input, reason: 'copy-failed'});
    }
  }
  return {imported, duplicates, failures, analysisFallbacks};
}
