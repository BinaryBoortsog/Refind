import {screenshotsAcceptedAtCommit} from '@/utils/screenshotCommit';
import {makeItem} from './automaticScreenshotTestUtils';

describe('atomic screenshot commit filtering', () => {
  test('prevents a duplicate that arrived while another importer was analyzing', () => {
    const existing = makeItem({id: 'automatic-winner', fingerprint: 'md5:same'});
    const staleManualResult = makeItem({id: 'manual-loser', importOrigin: 'photo-library', fingerprint: 'md5:same'});

    expect(screenshotsAcceptedAtCommit([staleManualResult], [existing])).toEqual([]);
  });

  test('preserves the explicit import-duplicate-anyway choice', () => {
    const existing = makeItem({id: 'existing', fingerprint: 'md5:same'});
    const duplicate = makeItem({id: 'duplicate', fingerprint: 'md5:same'});

    expect(screenshotsAcceptedAtCommit([duplicate], [existing], true)).toEqual([duplicate]);
  });
});
