import {
  isCreatedAfterEnablement,
  isLikelyScreenshot,
  resolveAndroidPhotoAccess,
} from '@/services/automaticScreenshots/detection';

describe('automatic screenshot MediaStore detection', () => {
  test.each([
    ['Pictures/Screenshots/', 'IMG_100.png'],
    ['DCIM/Screenshots/', 'image.png'],
    ['Screenshots/', 'capture.png'],
    ['Pictures/', 'Screenshot 2026-08-01.png'],
    ['Pictures/', 'Screen_Shot_101.webp'],
    ['Pictures/', '스크린샷_20260801.png'],
    ['Pictures/스크린샷/', '이미지.png'],
  ])('accepts screenshot path/name %s %s', (relativePath, displayName) => {
    expect(isLikelyScreenshot({relativePath, displayName})).toBe(true);
  });

  test.each([
    ['DCIM/Camera/', 'IMG_20260801_120000.jpg'],
    ['Pictures/Vacation/', 'beach.png'],
    ['Download/', 'receipt.jpg'],
  ])('rejects ordinary camera/photo media %s %s', (relativePath, displayName) => {
    expect(isLikelyScreenshot({relativePath, displayName})).toBe(false);
  });

  test('maps Android 12, 13, and 14 full/partial/denied permissions', () => {
    expect(resolveAndroidPhotoAccess(32, {readExternalStorage: true})).toBe('full');
    expect(resolveAndroidPhotoAccess(32, {})).toBe('denied');
    expect(resolveAndroidPhotoAccess(33, {readMediaImages: true})).toBe('full');
    expect(resolveAndroidPhotoAccess(33, {})).toBe('denied');
    expect(resolveAndroidPhotoAccess(34, {readMediaImages: true, readMediaVisualUserSelected: true})).toBe('full');
    expect(resolveAndroidPhotoAccess(34, {readMediaVisualUserSelected: true})).toBe('partial');
    expect(resolveAndroidPhotoAccess(34, {})).toBe('denied');
  });

  test('accepts only media created after enablement, including same-second DATE_ADDED', () => {
    const enabledAt = 10_500;
    expect(isCreatedAfterEnablement({dateAdded: 10_000}, enabledAt)).toBe(true);
    expect(isCreatedAfterEnablement({dateAdded: 9_000}, enabledAt)).toBe(false);
    expect(isCreatedAfterEnablement({dateAdded: 20_000, dateTaken: 10_499}, enabledAt)).toBe(false);
    expect(isCreatedAfterEnablement({dateAdded: 20_000, dateTaken: 10_500}, enabledAt)).toBe(true);
  });
});
