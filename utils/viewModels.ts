import {Reminder, ScreenshotItem} from '@/types';
import {actionReason} from '@/utils/actionScore';

export function homeStatusCounts(items: ScreenshotItem[]) {
  return {
    inbox: items.filter(item => item.status === 'inbox').length,
    needsAction: items.filter(item => item.status === 'needs-action').length,
    organized: items.filter(item => item.status === 'organized').length,
    archived: items.filter(item => item.status === 'archived').length,
  };
}

export type ReminderGroup = 'Overdue' | 'Today' | 'Upcoming' | 'Completed';

export function reminderGroup(reminder: Reminder, now = new Date()): ReminderGroup {
  if (reminder.completed) return 'Completed';
  const at = new Date(reminder.at);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const tomorrow = start + 864e5;
  if (at.getTime() < start) return 'Overdue';
  if (at.getTime() < tomorrow) return 'Today';
  return 'Upcoming';
}
