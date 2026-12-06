import type {PendingScreenshot, ScreenshotMonitorState, ScreenshotNotificationAction} from '@/modules/refind-screenshot-monitor';
import type {ScreenshotImportInput, ScreenshotImportResult} from '@/services/importScreenshots';
import type {ScreenshotAnalyzer, ScreenshotItem} from '@/types';
import {isCreatedAfterEnablement, isLikelyScreenshot} from '@/services/automaticScreenshots/detection';
import type {AutomaticScreenshotMonitor} from '@/services/automaticScreenshots/nativeMonitor';

export type AutomaticImportSnapshot = {
  enabled: boolean;
  screenshots: ScreenshotItem[];
  analyzer?: ScreenshotAnalyzer;
};

export type AutomaticImportDependencies = {
  monitor: AutomaticScreenshotMonitor;
  getSnapshot(): AutomaticImportSnapshot;
  importBatch(inputs: ScreenshotImportInput[], existing: ScreenshotItem[], options: {analyzer?: ScreenshotAnalyzer}): Promise<ScreenshotImportResult>;
  addScreenshots(items: ScreenshotItem[]): ScreenshotItem[];
  deleteScreenshot(id: string): void;
  deletePrivateFile(uri?: string): Promise<void>;
  organizeScreenshot(id?: string, openFolderPicker?: boolean): void;
};

export type AutomaticImportSummary = {
  imported: number;
  duplicates: number;
  rejected: number;
  failures: number;
  analysisFallbacks: number;
  pausedForPermission: boolean;
};

const emptySummary = (): AutomaticImportSummary => ({imported: 0, duplicates: 0, rejected: 0, failures: 0, analysisFallbacks: 0, pausedForPermission: false});

export class AutomaticScreenshotImportCoordinator {
  private tail: Promise<void> = Promise.resolve();
  private generation = 0;

  constructor(private readonly dependencies: AutomaticImportDependencies) {}

  requestPermissions() { return this.dependencies.monitor.requestPermissions(); }
  getState() { return this.dependencies.monitor.getState(); }

  async enable(): Promise<ScreenshotMonitorState> {
    const permission = await this.dependencies.monitor.requestPermissions();
    if (permission.photoPermission !== 'full') return permission;
    this.generation += 1;
    return this.dependencies.monitor.setEnabled(true);
  }

  async disable(): Promise<ScreenshotMonitorState> {
    this.generation += 1;
    return this.dependencies.monitor.setEnabled(false);
  }

  async clearHistory(): Promise<void> {
    this.generation += 1;
    await this.dependencies.monitor.setEnabled(false);
    await this.dependencies.monitor.clearHistory();
  }

  async deleteImportedScreenshot(item: ScreenshotItem): Promise<void> {
    if (item.importOrigin === 'automatic' && item.autoImportToken) {
      // Keep native MediaStore history in sync so an intentional deletion is
      // never treated as crash recovery on the next reconciliation.
      await this.dependencies.monitor.discardImport(item.autoImportToken).catch(() => undefined);
    }
    await this.dependencies.deletePrivateFile(item.imageUri);
    this.dependencies.deleteScreenshot(item.id);
  }

  configureFromPreference(): Promise<AutomaticImportSummary> {
    const snapshot = this.dependencies.getSnapshot();
    if (!snapshot.enabled) return this.enqueue(async () => {
      await this.disable();
      await this.consumeActions(await this.dependencies.monitor.consumeNotificationActions());
      return emptySummary();
    });
    return this.enqueue(async () => {
      const state = await this.dependencies.monitor.getState();
      if (state.photoPermission !== 'full') return {...emptySummary(), pausedForPermission: true};
      await this.dependencies.monitor.setEnabled(true);
      return this.runReconciliation(this.generation);
    });
  }

  reconcile(): Promise<AutomaticImportSummary> {
    const generation = this.generation;
    return this.enqueue(() => this.runReconciliation(generation));
  }

  processNotificationActions(): Promise<void> {
    return this.enqueue(async () => this.consumeActions(await this.dependencies.monitor.consumeNotificationActions()));
  }

  private async runReconciliation(generation: number): Promise<AutomaticImportSummary> {
    let before = this.dependencies.getSnapshot();
    const initialActions = await this.dependencies.monitor.consumeNotificationActions();
    const deferredOrganizeActions = initialActions.filter(
      action => action.type === 'organize' || action.type === 'choose-folder',
    );
    await this.consumeActions(initialActions.filter(action => action.type === 'undo'));
    before = this.dependencies.getSnapshot();
    if (!before.enabled || generation !== this.generation) {
      await this.consumeActions(deferredOrganizeActions);
      return emptySummary();
    }
    const state = await this.dependencies.monitor.getState();
    if (state.photoPermission !== 'full') {
      await this.consumeActions(deferredOrganizeActions);
      return {...emptySummary(), pausedForPermission: true};
    }
    await this.dependencies.monitor.syncFingerprints(before.screenshots.map(item => item.fingerprint).filter((value): value is string => Boolean(value)));
    const pending = await this.dependencies.monitor.reconcile();
    const valid: PendingScreenshot[] = [];
    const seenTokens = new Set<string>();
    let rejected = 0;
    for (const candidate of pending) {
      if (seenTokens.has(candidate.token)) continue;
      seenTokens.add(candidate.token);
      if (isLikelyScreenshot(candidate) && isCreatedAfterEnablement(candidate, state.enabledAt)) valid.push(candidate);
      else {
        rejected += 1;
        await this.dependencies.monitor.discardImport(candidate.token);
      }
    }
    let response: ScreenshotImportResult = {imported: [], duplicates: [], failures: [], analysisFallbacks: []};
    if (valid.length) {
      const latest = this.dependencies.getSnapshot();
      response = await this.dependencies.importBatch(valid.map(toImportInput), latest.screenshots, {analyzer: latest.analyzer});
    }
    if (generation !== this.generation || !this.dependencies.getSnapshot().enabled) {
      await Promise.all(response.imported.map(item => this.dependencies.deletePrivateFile(item.imageUri)));
      await this.consumeActions(deferredOrganizeActions);
      return {...emptySummary(), rejected};
    }
    const latestFingerprints = new Set(this.dependencies.getSnapshot().screenshots.map(item => item.fingerprint).filter(Boolean));
    const accepted: ScreenshotItem[] = [];
    for (const item of response.imported) {
      if (item.fingerprint && latestFingerprints.has(item.fingerprint)) {
        await this.dependencies.deletePrivateFile(item.imageUri);
        if (item.autoImportToken) await this.dependencies.monitor.discardImport(item.autoImportToken);
        continue;
      }
      if (item.autoImportToken) {
        const acknowledged = await this.dependencies.monitor.acknowledgeImport(item.autoImportToken, item.id, item.imageUri);
        if (!acknowledged) {
          // Undo/disable may have tombstoned the native entry while analysis
          // was running. Never resurrect it in the JS library.
          await this.dependencies.deletePrivateFile(item.imageUri);
          continue;
        }
      }
      accepted.push(item);
      if (item.fingerprint) latestFingerprints.add(item.fingerprint);
    }
    if (accepted.length) {
      const committed = this.dependencies.addScreenshots(accepted);
      const committedIds = new Set(committed.map(item => item.id));
      for (const loser of accepted.filter(item => !committedIds.has(item.id))) {
        if (loser.autoImportToken) await this.dependencies.monitor.discardImport(loser.autoImportToken);
        await this.dependencies.deletePrivateFile(loser.imageUri);
      }
      accepted.splice(0, accepted.length, ...committed);
    }
    for (const duplicate of response.duplicates) {
      if (duplicate.autoImportToken) await this.dependencies.monitor.discardImport(duplicate.autoImportToken);
    }
    await this.dependencies.monitor.syncFingerprints(this.dependencies.getSnapshot().screenshots.map(item => item.fingerprint).filter((value): value is string => Boolean(value)));
    await this.consumeActions([...deferredOrganizeActions, ...await this.dependencies.monitor.consumeNotificationActions()]);
    return {
      imported: accepted.length,
      duplicates: response.duplicates.length + response.imported.length - accepted.length,
      rejected,
      failures: response.failures.length,
      analysisFallbacks: response.analysisFallbacks.length,
      pausedForPermission: false,
    };
  }

  private async consumeActions(actions: ScreenshotNotificationAction[]) {
    for (const action of actions) {
      const item = this.findActionItem(action);
      if (action.type === 'undo') {
        if (!item || item.importOrigin !== 'automatic') continue;
        await this.deleteImportedScreenshot(item);
      } else if (action.type === 'organize' || action.type === 'choose-folder') {
        this.dependencies.organizeScreenshot(item?.id, action.type === 'choose-folder');
      }
    }
  }

  private findActionItem(action: ScreenshotNotificationAction) {
    return this.dependencies.getSnapshot().screenshots.find(item =>
      (action.screenshotId && item.id === action.screenshotId) || item.autoImportToken === action.token,
    );
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = this.tail.then(work, work);
    this.tail = result.then(() => undefined, () => undefined);
    return result;
  }
}

function toImportInput(candidate: PendingScreenshot): ScreenshotImportInput {
  return {
    uri: candidate.uri,
    origin: 'automatic',
    fileName: candidate.displayName,
    mimeType: candidate.mimeType,
    fileSize: candidate.fileSize,
    assetId: candidate.mediaStoreId,
    autoImportToken: candidate.token,
  };
}
