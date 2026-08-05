import { createClient } from "@supabase/supabase-js";
import {consumeReFindAiQuota} from '../_shared/aiQuota.ts';

declare const Deno: {
  serve: (handler: (req: Request) => Response | Promise<Response>) => void;
  env: {
    get: (key: string) => string | undefined;
  };
};

const cors = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'};
const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status, headers: {...cors, 'Content-Type': 'application/json'}});
const allowedMime = /^image\/(png|jpe?g|webp)$/;
const maxImageBytes = 10 * 1024 * 1024;
const maxRequestBytes = Math.ceil(maxImageBytes * 4 / 3) + 16 * 1024;

async function readBodyWithLimit(req: Request, maximumBytes: number): Promise<string | undefined> {
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maximumBytes) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
}

function parseModelJson(content: unknown): Record<string, unknown> | undefined {
  if (typeof content !== 'string') return undefined;
  const first = content.indexOf('{');
  const last = content.lastIndexOf('}');
  if (first < 0 || last <= first) return undefined;
  try {
    const parsed = JSON.parse(content.slice(first, last + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : undefined;
  } catch { return undefined; }
}

const screenshotSources = new Set(['instagram', 'tiktok', 'youtube', 'browser', 'messages', 'maps', 'shopping', 'unknown', 'other']);
const optionalString = (value: unknown, maximumLength: number) => typeof value === 'string'
  ? value.trim().slice(0, maximumLength) || undefined
  : undefined;
const requiredString = (value: unknown, fallback: string, maximumLength: number) => optionalString(value, maximumLength) || fallback;

function stringTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value
    .filter((tag): tag is string => typeof tag === 'string')
    .map(tag => tag.trim().slice(0, 40))
    .filter(Boolean)))
    .slice(0, 12);
}

function imageHeaderMatchesMime(base64: string, mimeType: string): boolean {
  try {
    const header = Uint8Array.from(atob(base64.slice(0, 32)), character => character.charCodeAt(0));
    if (mimeType === 'image/png') return header.length >= 8
      && header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47
      && header[4] === 0x0d && header[5] === 0x0a && header[6] === 0x1a && header[7] === 0x0a;
    if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
      return header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    }
    if (mimeType === 'image/webp') {
      return header.length >= 12
        && String.fromCharCode(...header.slice(0, 4)) === 'RIFF'
        && String.fromCharCode(...header.slice(8, 12)) === 'WEBP';
    }
    return false;
  } catch { return false; }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', {headers: cors});
  if (req.method !== 'POST') return jsonResponse({error: 'Method not allowed'}, 405);
  try {
    const authorization = req.headers.get('Authorization');
    if (!authorization?.startsWith('Bearer ')) return jsonResponse({error: 'Unauthorized'}, 401);
    const accessToken = authorization.slice('Bearer '.length).trim();
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    if (!accessToken) return jsonResponse({error: 'Unauthorized'}, 401);
    if (!supabaseUrl || !supabaseAnonKey) return jsonResponse({error: 'Analysis is temporarily unavailable'}, 500);
    const supabase = createClient(supabaseUrl, supabaseAnonKey);
    const {data: {user}, error} = await supabase.auth.getUser(accessToken);
    if (error || !user) return jsonResponse({error: 'Unauthorized'}, 401);

    const declaredLength = Number(req.headers.get('content-length'));
    if (Number.isFinite(declaredLength) && declaredLength > maxRequestBytes) {
      return jsonResponse({error: 'Image is too large; maximum is 10 MB'}, 413);
    }
    const requestText = await readBodyWithLimit(req, maxRequestBytes);
    if (requestText === undefined) return jsonResponse({error: 'Image is too large; maximum is 10 MB'}, 413);
    let body: Record<string, unknown>;
    try {
      const decoded = JSON.parse(requestText);
      if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) throw new Error('Invalid body');
      body = decoded as Record<string, unknown>;
    } catch {
      return jsonResponse({error: 'Send one JPEG, PNG, or WebP image'}, 415);
    }
    if (Object.keys(body).some(key => !['imageBase64', 'mimeType'].includes(key))) {
      return jsonResponse({error: 'Send one image per analysis request'}, 415);
    }
    const imageBase64 = body?.imageBase64;
    const mimeType = body?.mimeType;
    if (typeof imageBase64 !== 'string'
      || !imageBase64.length
      || imageBase64.length % 4 !== 0
      || !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64)
      || typeof mimeType !== 'string'
      || !allowedMime.test(mimeType)) return jsonResponse({error: 'Only JPEG, PNG, and WebP images are supported'}, 415);
    if (!imageHeaderMatchesMime(imageBase64, mimeType)) return jsonResponse({error: 'The uploaded data is not a valid JPEG, PNG, or WebP image'}, 415);
    const estimatedBytes = Math.floor(imageBase64.replace(/=+$/, '').length * 3 / 4);
    if (estimatedBytes > maxImageBytes) return jsonResponse({error: 'Image is too large; maximum is 10 MB'}, 413);

    let quotaAllowed: boolean;
    try { quotaAllowed = await consumeReFindAiQuota(supabaseUrl, user.id, 'analyze'); }
    catch (quotaError) {
      console.error('Analysis quota failure', quotaError instanceof Error ? quotaError.message : 'unknown');
      return jsonResponse({error: 'Analysis is temporarily unavailable'}, 500);
    }
    if (!quotaAllowed) return jsonResponse({error: 'Cloud analysis limit reached; try again in an hour'}, 429);

    const apiKey = Deno.env.get('OPENROUTER_API_KEY');
    if (!apiKey) return jsonResponse({error: 'Analysis is temporarily unavailable'}, 500);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 120_000);
    let raw: Record<string, unknown>;
    try {
      const provider = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'HTTP-Referer': 'https://refind.app', 'X-Title': 'ReFind'},
        body: JSON.stringify({
          model: Deno.env.get('OPENROUTER_MODEL') || 'google/gemma-4-26b-a4bt-it:free',
          temperature: 0,
          max_tokens: 1500,
          messages: [
            {role: 'system', content: `You are a screenshot analysis assistant for ReFind, a personal screenshot library app. Analyze the screenshot image and return ONE JSON object only — no markdown, no explanation, just the raw JSON.

Return these exact keys:
- extractedText: (string) All visible text in the screenshot, copied exactly as shown. Include prices, labels, captions, UI text, product names, ingredients, addresses, everything readable.
- suggestedTitle: (string) A short, human-friendly title describing what this screenshot is about. Max 160 chars.
- summary: (string) 1–2 sentences describing the content and why someone might have saved it.
- primaryCategory: (string) The broad category of the screenshot, must be one of: Fashion, Food, Travel, Shopping, Technology, Education, Fitness, Beauty, Health, Home, Work, Finance, Entertainment, Events, Other.
- secondaryCategory: (string) A subcategory based on primaryCategory. Example: for Fashion -> Clothing, Footwear, Bags, Accessories. For Food -> Recipe, Restaurant, Product. For Technology -> Electronics, Software. Use "Other" if uncertain.
- itemType: (string) The precise item type based on secondaryCategory. Example: for Fashion->Footwear -> Sneakers, Boots, Sandals. For Fashion->Clothing -> Shirt, Jacket, Dress, Pants. Use "Other" if uncertain.
- attributes: (object) Key-value pairs for visible attributes. Use null if uncertain. Keys: brand, color, material, style, gender, size. Do not invent details not visible in the screenshot.
- classificationConfidence: (number) Your confidence in the primaryCategory, secondaryCategory, and itemType from 0.0 to 1.0.
- suggestedCollectionName: (string | null) A short topic name for grouping (e.g. "Recipes", "Fashion", "Travel", "Work"). Null if unclear.
- suggestedTags: (string[]) 4–10 descriptive tags. IMPORTANT: tag by what you visually SEE, not just what is written. Examples: if you see clothing → include "fashion", "clothing", and specific items like "dress" or "sneakers". Do not repeat primaryCategory, secondaryCategory, or itemType unless useful.
- suggestedSource: (string) One of: instagram, tiktok, youtube, browser, messages, maps, shopping, other, unknown.
- suggestedAction: (string | null) What the user likely wants to do with this. Null if unclear.
- detectedDate: (string | null) Any date or time mentioned in the screenshot.
- detectedPlace: (string | null) Any location, city, restaurant, or address visible.
- detectedProduct: (string | null) Brand name, app name, store, or product visible.
- detectedEvent: (string | null) Any event, sale, or occasion mentioned.
- detectedPrice: (string | null) Any price or discount visible.
- confidence: (number) Your confidence in the overall analysis from 0.0 to 1.0.

Example Sneaker output:
{ "primaryCategory": "Fashion", "secondaryCategory": "Footwear", "itemType": "Sneakers", "attributes": { "brand": "Nike", "color": "White", "material": null, "style": "Running", "gender": null, "size": null }, "classificationConfidence": 0.94, "suggestedTags": ["nike", "white", "running", "sale"], ... }

Do not invent URLs. Do not limit tags to only text you can read — visual content type tags are essential.`},
            {role: 'user', content: [{type: 'text', text: 'Analyze this screenshot for ReFind.'}, {type: 'image_url', image_url: {url: `data:${mimeType};base64,${imageBase64}`}}]},
          ],
        }),
      });
      if ([404, 429, 503].includes(provider.status)) return jsonResponse({error: 'The free analysis model is busy; please try again shortly'}, 429);
      if (!provider.ok) {
        const detail = (await provider.text()).slice(0, 800);
        console.error('OpenRouter failure', provider.status, detail);
        return jsonResponse({error: 'Analysis provider failed'}, 500);
      }
      raw = await provider.json();
    } finally {
      clearTimeout(timeout);
    }
    const choices = Array.isArray(raw.choices) ? raw.choices : [];
    const firstChoice = choices[0] && typeof choices[0] === 'object' ? choices[0] as Record<string, unknown> : undefined;
    const message = firstChoice?.message && typeof firstChoice.message === 'object' ? firstChoice.message as Record<string, unknown> : undefined;
    const parsed = parseModelJson(message?.content);
    if (!parsed) return jsonResponse({error: 'Analysis returned an invalid response; the screenshot is still safe in ReFind'}, 500);
    const validCoreFields = typeof parsed.suggestedTitle === 'string'
      && typeof parsed.extractedText === 'string'
      && Array.isArray(parsed.suggestedTags)
      && parsed.suggestedTags.every(tag => typeof tag === 'string')
      && typeof parsed.suggestedSource === 'string'
      && typeof parsed.confidence === 'number'
      && Number.isFinite(parsed.confidence);
    if (!validCoreFields) return jsonResponse({error: 'Analysis returned unusable details; the screenshot is still safe in ReFind'}, 500);
    const source = optionalString(parsed.suggestedSource, 40);
    return jsonResponse({
      suggestedTitle: requiredString(parsed.suggestedTitle, 'Screenshot to review', 160),
      extractedText: requiredString(parsed.extractedText, '', 50_000),
      summary: optionalString(parsed.summary, 1_500),
      suggestedCollectionName: optionalString(parsed.suggestedCollectionName, 60),
      suggestedTags: stringTags(parsed.suggestedTags),
      suggestedSource: source && screenshotSources.has(source) ? source : 'unknown',
      suggestedAction: optionalString(parsed.suggestedAction, 500),
      detectedDate: optionalString(parsed.detectedDate, 120),
      detectedPlace: optionalString(parsed.detectedPlace, 240),
      detectedProduct: optionalString(parsed.detectedProduct, 240),
      detectedEvent: optionalString(parsed.detectedEvent, 240),
      detectedPrice: optionalString(parsed.detectedPrice, 120),
      confidence: typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence) ? Math.max(0, Math.min(1, parsed.confidence)) : 0.5,
      primaryCategory: optionalString(parsed.primaryCategory, 100),
      secondaryCategory: optionalString(parsed.secondaryCategory, 100),
      itemType: optionalString(parsed.itemType, 100),
      classificationConfidence: typeof parsed.classificationConfidence === 'number' && Number.isFinite(parsed.classificationConfidence) ? Math.max(0, Math.min(1, parsed.classificationConfidence)) : 0.5,
      attributes: typeof parsed.attributes === 'object' && parsed.attributes && !Array.isArray(parsed.attributes) ? parsed.attributes : undefined,
    });
  } catch (error) {
    console.error(error);
    return jsonResponse({error: error instanceof Error && error.name === 'AbortError' ? 'Analysis timed out; please try again' : 'Analysis failed; please try again'}, 500);
  }
});
