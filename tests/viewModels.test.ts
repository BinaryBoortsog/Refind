import {homeStatusCounts, reminderGroup} from '@/utils/viewModels';
import {fixtures} from './fixtures';

describe('screen view models', () => {
  test('builds distinct Home status counts', () => {
    expect(homeStatusCounts(fixtures)).toEqual({inbox: 1, needsAction: 1, organized: 1, archived: 0});
  });

  test('groups stored reminders by urgency and completion', () => {
    const now = new Date('2026-08-01T12:00:00');
    expect(reminderGroup({id: '1', screenshotId: 'x', at: '2026-07-31T10:00:00', completed: false}, now)).toBe('Overdue');
    expect(reminderGroup({id: '2', screenshotId: 'x', at: '2026-08-01T18:00:00', completed: false}, now)).toBe('Today');
    expect(reminderGroup({id: '3', screenshotId: 'x', at: '2026-08-04T09:00:00', completed: false}, now)).toBe('Upcoming');
    expect(reminderGroup({id: '4', screenshotId: 'x', at: '2026-07-01T09:00:00', completed: true}, now)).toBe('Completed');
  });
});
