import {ScreenshotItem} from '@/types';
export function actionReason(item: ScreenshotItem) {
  const reasons: string[] = [];
  let score = 0;
  if (item.status === 'archived') return {score, reasons};
  if (item.reminderAt) { score += 5; reasons.push('Reminder scheduled'); }
  if (item.suggestedAction) { score += 3; reasons.push(item.suggestedAction); }
  if (item.status === 'needs-action') { score += 5; reasons.push('Marked as Needs Action'); }
  if (Date.now() - new Date(item.createdAt).getTime() > 30 * 864e5) { score += 1; reasons.push('Saved over 30 days ago'); }
  return {score, reasons};
}
