import {AutomaticScreenshotImportCoordinator} from '@/services/automaticScreenshots/coordinator';
import {automaticScreenshotNotification} from '@/services/automaticScreenshots/notificationContract';
import {FakeAutomaticScreenshotMonitor, makeItem} from './automaticScreenshotTestUtils';
import type {ScreenshotItem} from '@/types';

function actionHarness(item: ScreenshotItem) {
  const monitor = new FakeAutomaticScreenshotMonitor();
  let screenshots = [item];
  const deletedFiles: string[] = [];
  const removed: string[] = [];
  const organized: Array<string | undefined> = [];
  const coordinator = new AutomaticScreenshotImportCoordinator({
    monitor,
    getSnapshot: () => ({enabled: false, screenshots}),
    importBatch: async () => ({imported: [], duplicates: [], failures: [], analysisFallbacks: []}),
    addScreenshots: () => [],
    deleteScreenshot: id => { removed.push(id); screenshots = screenshots.filter(screenshot => screenshot.id !== id); },
    deletePrivateFile: async uri => { if (uri) deletedFiles.push(uri); },
    organizeScreenshot: id => organized.push(id),
  });
  return {coordinator, monitor, deletedFiles, removed, organized, getScreenshots: () => screenshots};
}

describe('automatic screenshot notification actions', () => {
  test('uses the required notification copy and actions', () => {
    expect(automaticScreenshotNotification).toEqual({
      title: 'Screenshot saved to ReFind',
      body: 'Open your Inbox to organize it.',
      actions: ['Organize', 'Undo'],
    });
  });

  test('Organize opens the imported screenshot', async () => {
    const harness = actionHarness(makeItem());
    harness.monitor.actions = [{type: 'organize', token: 'ms-101', screenshotId: 'shot-101'}];

    await harness.coordinator.processNotificationActions();

    expect(harness.organized).toEqual(['shot-101']);
  });

  test('Undo removes only an automatic ReFind record and private file', async () => {
    const item = makeItem();
    const harness = actionHarness(item);
    harness.monitor.actions = [{type: 'undo', token: 'ms-101', screenshotId: item.id}];

    await harness.coordinator.processNotificationActions();

    expect(harness.deletedFiles).toEqual([item.imageUri]);
    expect(harness.removed).toEqual([item.id]);
    expect(harness.monitor.discarded).toEqual([item.autoImportToken]);
    expect(harness.getScreenshots()).toEqual([]);
    expect(harness.deletedFiles).not.toContain('content://media/external/images/media/101');
  });

  test('Undo refuses to delete a manual Gallery import', async () => {
    const item = makeItem({importOrigin: 'photo-library'});
    const harness = actionHarness(item);
    harness.monitor.actions = [{type: 'undo', token: 'ms-101', screenshotId: item.id}];

    await harness.coordinator.processNotificationActions();

    expect(harness.deletedFiles).toEqual([]);
    expect(harness.removed).toEqual([]);
    expect(harness.getScreenshots()).toEqual([item]);
  });

  test('intentional deletion forgets native automatic-import recovery history', async () => {
    const item = makeItem();
    const harness = actionHarness(item);

    await harness.coordinator.deleteImportedScreenshot(item);

    expect(harness.monitor.discarded).toEqual(['ms-101']);
    expect(harness.deletedFiles).toEqual([item.imageUri]);
    expect(harness.removed).toEqual([item.id]);
  });
});
