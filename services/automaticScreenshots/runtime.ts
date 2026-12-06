import {AppState} from 'react-native';
import {useAppStore} from '@/stores/useAppStore';
import {importScreenshots} from '@/services/importScreenshots';
import {deleteLocalScreenshotFile} from '@/services/localData';
import {AutomaticScreenshotImportCoordinator} from '@/services/automaticScreenshots/coordinator';
import {automaticScreenshotMonitor} from '@/services/automaticScreenshots/nativeMonitor';

let organizeHandler: (id?: string, openFolderPicker?: boolean) => void = () => {};

export const automaticScreenshotCoordinator = new AutomaticScreenshotImportCoordinator({
  monitor: automaticScreenshotMonitor,
  getSnapshot: () => {
    const state = useAppStore.getState();
    return {
      enabled: state.settings.automaticScreenshotImportEnabled,
      screenshots: state.screenshots,
    };
  },
  importBatch: importScreenshots,
  addScreenshots: items => useAppStore.getState().addScreenshots(items),
  deleteScreenshot: id => useAppStore.getState().deleteScreenshot(id),
  deletePrivateFile: deleteLocalScreenshotFile,
  organizeScreenshot: (id, openFolderPicker) => organizeHandler(id, openFolderPicker),
});

export function startAutomaticScreenshotRuntime(onOrganize: (id?: string, openFolderPicker?: boolean) => void) {
  organizeHandler = onOrganize;
  const run = () => automaticScreenshotCoordinator.reconcile().catch(() => undefined);
  const nativeSubscription = automaticScreenshotMonitor.addChangeListener(event => {
    if (event.reason !== 'reconcile') run();
  });
  const appStateSubscription = AppState.addEventListener('change', state => { if (state === 'active') run(); });
  run();
  return () => {
    nativeSubscription.remove();
    appStateSubscription.remove();
    organizeHandler = () => {};
  };
}

export function applyAutomaticScreenshotPreference() {
  return automaticScreenshotCoordinator.configureFromPreference();
}
