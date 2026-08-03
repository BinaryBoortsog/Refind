import {AppState} from 'react-native';
import {useAppStore} from '@/stores/useAppStore';
import {importScreenshots} from '@/services/importScreenshots';
import {deleteLocalScreenshotFile} from '@/services/localData';
import {remoteAnalysisConfigured, remoteScreenshotAnalyzer} from '@/services/analysis/remoteAnalyzer';
import {AutomaticScreenshotImportCoordinator} from '@/services/automaticScreenshots/coordinator';
import {automaticScreenshotMonitor} from '@/services/automaticScreenshots/nativeMonitor';

let organizeHandler: (id?: string) => void = () => {};

export const automaticScreenshotCoordinator = new AutomaticScreenshotImportCoordinator({
  monitor: automaticScreenshotMonitor,
  getSnapshot: () => {
    const state = useAppStore.getState();
    return {
      enabled: state.settings.automaticScreenshotImportEnabled,
      screenshots: state.screenshots,
      analyzer: state.settings.cloudAnalysisEnabled && remoteAnalysisConfigured ? remoteScreenshotAnalyzer : undefined,
    };
  },
  importBatch: importScreenshots,
  addScreenshots: items => useAppStore.getState().addScreenshots(items),
  deleteScreenshot: id => useAppStore.getState().deleteScreenshot(id),
  deletePrivateFile: deleteLocalScreenshotFile,
  organizeScreenshot: id => organizeHandler(id),
});

export function startAutomaticScreenshotRuntime(onOrganize: (id?: string) => void) {
  organizeHandler = onOrganize;
  const run = () => automaticScreenshotCoordinator.reconcile().catch(() => undefined);
  const nativeSubscription = automaticScreenshotMonitor.addChangeListener(event => {
    // A reconcile request is already serialized by the coordinator. Ignore that
    // origin defensively so an older native build cannot recursively trigger it.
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
