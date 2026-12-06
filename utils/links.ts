import type {ScreenshotItem} from '@/types';

const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>'")\]]+/gi;
const LABELED_CODE_PATTERN =
  /(?:tracking(?:\s*(?:no|num(?:ber)?|id|#))?|track(?:\s*(?:no|num(?:ber)?|#))?|order(?:\s*(?:no|num(?:ber)?|id|#))?|confirmation(?:\s*(?:code|no|num(?:ber)?|#))?|booking(?:\s*(?:ref|code|no|#))?|reservation(?:\s*(?:code|no|#))?|waybill(?:\s*(?:no|#))?|awb(?:\s*(?:no|#))?|invoice(?:\s*(?:no|#))?|ref(?:erence)?(?:\s*(?:no|code|#))?|promo(?:\s*code)?|coupon(?:\s*code)?|voucher(?:\s*code)?|otp|verification\s*code|pin\s*code|운송장\s*(?:번호)?|송장\s*(?:번호)?|주문\s*(?:번호)?|예약\s*(?:번호)?|인증\s*(?:번호)?)\s*[:#\-]?\s*([A-Z0-9][A-Z0-9-]{3,27}[A-Z0-9])/gi;
const UPS_PATTERN = /\b1Z[A-Z0-9]{16}\b/gi;
const LONG_TRACKING_PATTERN = /\b(?:\d{4}[-\s]\d{4}[-\s]\d{4}(?:[-\s]\d{4})?|\d{12,22})\b/g;

function cleanCandidateUrl(raw: string): string | undefined {
  const trimmed = raw.replace(/[.,;:!?)\]]+$/, '').trim();
  if (!trimmed) return undefined;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (!/^https?:$/.test(parsed.protocol) || !parsed.hostname.includes('.')) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function extractLinksFromText(text?: string): string[] {
  if (!text) return [];
  const matches = text.match(URL_PATTERN) ?? [];
  const seen = new Set<string>();
  const links: string[] = [];
  for (const match of matches) {
    const url = cleanCandidateUrl(match);
    if (url && !seen.has(url)) {
      seen.add(url);
      links.push(url);
    }
  }
  return links;
}

export function extractLinksFromScreenshot(item: Pick<ScreenshotItem, 'sourceUrl' | 'sharedText' | 'extractedText'>): string[] {
  const combined = [item.sourceUrl, item.sharedText, item.extractedText].filter(Boolean).join('\n');
  return extractLinksFromText(combined);
}

export function formatLinkLabel(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, '');
    const path = `${parsed.pathname === '/' ? '' : parsed.pathname}${parsed.search}`;
    return path ? `${host}${path}` : host;
  } catch {
    return url.replace(/^https?:\/\/(?:www\.)?/i, '');
  }
}

function cleanCodeCandidate(raw: string): string | undefined {
  const cleaned = raw.replace(/^[-#:\s]+|[-#:\s]+$/g, '').replace(/\s+/g, '-');
  if (cleaned.length < 4 || cleaned.length > 30) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return undefined;
  return cleaned;
}

export function extractCodesFromText(text?: string): string[] {
  if (!text) return [];
  const withoutUrls = text.replace(URL_PATTERN, ' ');
  const seen = new Set<string>();
  const codes: string[] = [];

  const pushCode = (candidate?: string) => {
    const clean = candidate ? cleanCodeCandidate(candidate) : undefined;
    if (!clean) return;
    const key = clean.toUpperCase();
    if (!seen.has(key)) {
      seen.add(key);
      codes.push(clean);
    }
  };

  for (const match of withoutUrls.matchAll(LABELED_CODE_PATTERN)) {
    const full = match[0];
    const token = match[1];
    const isPromoLabel = /(?:promo|coupon|voucher)/i.test(full);
    const isAllCaps = token === token.toUpperCase() && /^[A-Z0-9-]{4,20}$/.test(token);
    if (/\d/.test(token) || (isPromoLabel && isAllCaps)) {
      pushCode(token);
    }
  }

  for (const match of withoutUrls.match(UPS_PATTERN) ?? []) {
    pushCode(match.toUpperCase());
  }

  for (const match of withoutUrls.match(LONG_TRACKING_PATTERN) ?? []) {
    pushCode(match);
  }

  return codes;
}

export function extractCodesFromScreenshot(item: Pick<ScreenshotItem, 'sharedText' | 'extractedText'>): string[] {
  const combined = [item.sharedText, item.extractedText].filter(Boolean).join('\n');
  return extractCodesFromText(combined);
}
