import {PREBUILT_FOLDERS} from '@/constants/prebuiltFolders';
import {ensurePrebuiltFolders} from '@/utils/folders';
import {
  extractCodesFromScreenshot,
  extractCodesFromText,
  extractLinksFromScreenshot,
  extractLinksFromText,
  formatLinkLabel,
} from '@/utils/links';

describe('prebuilt folders and link extraction', () => {
  test('ensurePrebuiltFolders adds missing prebuilt folders without duplicating existing ones', () => {
    const custom = {
      id: 'folder-custom',
      name: 'Work',
      normalizedName: 'work',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const merged = ensurePrebuiltFolders([custom]);
    expect(merged.length).toBe(PREBUILT_FOLDERS.length + 1);
    expect(merged.map(f => f.name)).toEqual(expect.arrayContaining(['Work', 'Receipts', 'Places', 'Shopping', 'Links', 'Tickets', 'Notes']));

    const mergedAgain = ensurePrebuiltFolders(merged);
    expect(mergedAgain.length).toBe(merged.length);
  });

  test('extractLinksFromText cleans trailing punctuation and normalizes www links', () => {
    const text = 'Check out https://example.com/item?id=5). Also www.refind.app/guide, and ignore plain words.';
    expect(extractLinksFromText(text)).toEqual([
      'https://example.com/item?id=5',
      'https://www.refind.app/guide',
    ]);
  });

  test('extractLinksFromScreenshot deduplicates sourceUrl, sharedText, and extractedText links', () => {
    const links = extractLinksFromScreenshot({
      sourceUrl: 'https://shop.example.com/p/1',
      sharedText: 'https://shop.example.com/p/1',
      extractedText: 'Order link: https://track.example.com/123!',
    });
    expect(links).toEqual([
      'https://shop.example.com/p/1',
      'https://track.example.com/123',
    ]);
  });

  test('formatLinkLabel strips protocol and www for compact pills', () => {
    expect(formatLinkLabel('https://www.example.com/orders/123?tab=track')).toBe('example.com/orders/123?tab=track');
    expect(formatLinkLabel('https://refind.app/')).toBe('refind.app');
  });

  test('extractCodesFromText detects labeled tracking, order, promo, and carrier numbers', () => {
    const text = [
      'Order #RF-849201 confirmed on 2026-12-06',
      'Tracking: 1Z999AA10123456784',
      '운송장번호 1234-5678-9012',
      'Promo code: SAVE25',
      'Link https://shop.example.com/order/999999999999',
    ].join('\n');

    expect(extractCodesFromText(text)).toEqual([
      'RF-849201',
      '1Z999AA10123456784',
      '1234-5678-9012',
      'SAVE25',
    ]);
  });

  test('extractCodesFromScreenshot deduplicates extractedText and sharedText codes', () => {
    expect(
      extractCodesFromScreenshot({
        sharedText: 'Booking code: AB1234',
        extractedText: 'Booking code: AB1234 | OTP: 482910',
      }),
    ).toEqual(['AB1234', '482910']);
  });
});
