import {normalizeSearchText, parseNaturalQuery, searchCollections, searchScreenshots} from '@/utils/search';
import {fixtureCollections, fixtures} from './fixtures';

test('ranks screenshot title matches first', () => {
  expect(searchScreenshots(fixtures, fixtureCollections, 'Japan')[0].title).toMatch(/Japan/);
});

test('parses workflow and source language without forcing a fixed subject category', () => {
  expect(parseNaturalQuery('screenshots from Instagram').filters).toEqual({source: 'instagram'});
});

test('searches collection names and returns screenshots assigned to them', () => {
  expect(searchCollections(fixtureCollections, 'Japan trip')[0].id).toBe('japan-trip');
  expect(searchScreenshots(fixtures, fixtureCollections, 'Japan trip').map(item => item.id)).toContain('japan');
});

test('preserves Korean and mixed-language search text', () => {
  expect(normalizeSearchText('서울 맛집 React Native')).toBe('서울 맛집 react native');
  expect(searchScreenshots(fixtures, fixtureCollections, '서울 레스토랑')[0].id).toBe('food');
});

test('filters by collection, tag, and the explicit no-collection state', () => {
  expect(searchScreenshots(fixtures, fixtureCollections, '', {collectionId: 'seoul-places'}).map(item => item.id)).toEqual(['food']);
  const loose = {...fixtures[1], id: 'loose', collectionId: undefined, tags: ['receipt']};
  expect(searchScreenshots([...fixtures, loose], fixtureCollections, '', {tag: 'receipt', noCollection: true}).map(item => item.id)).toEqual(['loose']);
});

test('undefined Library filter fields do not erase natural-query workflow filters', () => {
  expect(searchScreenshots(fixtures, fixtureCollections, 'needs action', {
    status: undefined,
    source: undefined,
    collectionId: undefined,
  }).map(item => item.id)).toEqual(['task']);
});
