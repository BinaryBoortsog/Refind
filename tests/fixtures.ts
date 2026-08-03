import type {Collection, ScreenshotItem} from '@/types';

const now = new Date().toISOString();

export const fixtureCollections: Collection[] = [
  {id: 'japan-trip', name: 'Japan trip', normalizedName: 'japan travel', source: 'user', keywords: ['japan', 'tokyo', 'kyoto'], createdAt: now, updatedAt: now},
  {id: 'seoul-places', name: '서울 맛집', normalizedName: '서울 맛집', source: 'learned', keywords: ['서울', '맛집', '카페'], createdAt: now, updatedAt: now},
];

export const fixtures: ScreenshotItem[] = [
  {id: 'japan', imageUri: 'x', title: 'Japan travel inspiration', extractedText: 'Naoshima art island', collectionId: 'japan-trip', tags: ['japan', 'travel'], source: 'instagram', status: 'organized', isFavorite: true, createdAt: now, updatedAt: now},
  {id: 'food', imageUri: 'x', title: 'Myeongdong noodle bar', extractedText: '서울 레스토랑 restaurant', collectionId: 'seoul-places', tags: ['seoul'], source: 'instagram', suggestedAction: 'Make a reservation', status: 'inbox', isFavorite: false, createdAt: now, updatedAt: now},
  {id: 'task', imageUri: 'x', title: 'Concert tickets', extractedText: 'Book before Friday', tags: ['music'], source: 'browser', suggestedAction: 'Buy tickets', status: 'needs-action', isFavorite: false, createdAt: now, updatedAt: now},
];
