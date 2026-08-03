import {AutomaticScreenshotImportCoordinator, AutomaticImportDependencies} from '@/services/automaticScreenshots/coordinator';
import type {ScreenshotImportInput, ScreenshotImportResult} from '@/services/importScreenshots';
import type {ScreenshotAnalyzer, ScreenshotItem} from '@/types';
import {
  FakeAutomaticScreenshotMonitor,
  makeCandidate,
  makeImportResult,
  makeItem,
} from './automaticScreenshotTestUtils';

function createHarness(options: {
  monitor?: FakeAutomaticScreenshotMonitor;
  initial?: ScreenshotItem[];
  enabled?: boolean;
  analyzer?: ScreenshotAnalyzer;
  importBatch?: AutomaticImportDependencies['importBatch'];
} = {}) {
  const monitor = options.monitor || new FakeAutomaticScreenshotMonitor();
  let enabled = options.enabled ?? true;
  let screenshots = options.initial || [];
  const added: ScreenshotItem[][] = [];
  const removed: string[] = [];
  const deletedFiles: string[] = [];
  const organized: Array<string | undefined> = [];
  const importCalls: ScreenshotImportInput[][] = [];
  const importBatch = options.importBatch || (async (inputs: ScreenshotImportInput[]) => {
    importCalls.push(inputs);
    return makeImportResult({imported: inputs.map((input, index) => makeItem({
      id: `shot-${index + 101}`,
      imageUri: `file:///data/user/0/com.anonymous.refind/files/refind/screenshots/${index + 101}.png`,
      fingerprint: `md5:auto-${index + 101}`,
      autoImportToken: input.autoImportToken,
      mediaStoreId: input.assetId || undefined,
    }))});
  });
  const dependencies: AutomaticImportDependencies = {
    monitor,
    getSnapshot: () => ({enabled, screenshots, analyzer: options.analyzer}),
    importBatch: async (inputs, existing, importOptions) => {
      if (options.importBatch) importCalls.push(inputs);
      return importBatch(inputs, existing, importOptions);
    },
    addScreenshots: items => { added.push(items); screenshots = [...items, ...screenshots]; return items; },
    deleteScreenshot: id => { removed.push(id); screenshots = screenshots.filter(item => item.id !== id); },
    deletePrivateFile: async uri => { if (uri) deletedFiles.push(uri); },
    organizeScreenshot: id => organized.push(id),
  };
  const coordinator = new AutomaticScreenshotImportCoordinator(dependencies);
  return {
    coordinator,
    monitor,
    added,
    removed,
    deletedFiles,
    organized,
    importCalls,
    getScreenshots: () => screenshots,
    setEnabled: (value: boolean) => { enabled = value; },
  };
}

describe('automatic screenshot import coordinator', () => {
  test('restart reconciliation imports missed screenshots once and acknowledges native staging', async () => {
    const monitor = new FakeAutomaticScreenshotMonitor();
    monitor.candidates = [makeCandidate()];
    const harness = createHarness({monitor});

    const result = await harness.coordinator.configureFromPreference();

    expect(result.imported).toBe(1);
    expect(harness.monitor.enabledCalls).toContain(true);
    expect(harness.added.flat()).toHaveLength(1);
    expect(harness.monitor.acknowledged).toEqual([expect.objectContaining({token: 'ms-101', screenshotId: 'shot-101'})]);
  });

  test('duplicate callbacks are collapsed before using the existing importer', async () => {
    const monitor = new FakeAutomaticScreenshotMonitor();
    monitor.candidates = [makeCandidate(), makeCandidate()];
    const harness = createHarness({monitor});

    await harness.coordinator.reconcile();

    expect(harness.importCalls).toHaveLength(1);
    expect(harness.importCalls[0]).toHaveLength(1);
  });

  test('camera photos are rejected and their staged private copy is discarded', async () => {
    const monitor = new FakeAutomaticScreenshotMonitor();
    monitor.candidates = [makeCandidate({displayName: 'IMG_20260801_120000.jpg', relativePath: 'DCIM/Camera/', mimeType: 'image/jpeg'})];
    const harness = createHarness({monitor});

    const result = await harness.coordinator.reconcile();

    expect(result.rejected).toBe(1);
    expect(harness.importCalls).toHaveLength(0);
    expect(monitor.discarded).toEqual(['ms-101']);
  });

  test('existing importer duplicates are not added and native staging is discarded', async () => {
    const monitor = new FakeAutomaticScreenshotMonitor();
    const candidate = makeCandidate();
    monitor.candidates = [candidate];
    const harness = createHarness({monitor, importBatch: async inputs => ({imported: [], duplicates: inputs, failures: [], analysisFallbacks: []})});

    const result = await harness.coordinator.reconcile();

    expect(result.duplicates).toBe(1);
    expect(harness.added).toHaveLength(0);
    expect(monitor.discarded).toEqual(['ms-101']);
  });

  test('analyzer failure fallback still saves the screenshot to Inbox', async () => {
    const monitor = new FakeAutomaticScreenshotMonitor();
    monitor.candidates = [makeCandidate()];
    const harness = createHarness({monitor, importBatch: async () => makeImportResult({analysisFallbacks: ['AI provider unavailable']})});

    const result = await harness.coordinator.reconcile();

    expect(result).toEqual(expect.objectContaining({imported: 1, analysisFallbacks: 1}));
    expect(harness.added.flat()[0].status).toBe('inbox');
    expect(monitor.acknowledged).toHaveLength(1);
  });

  test('notification permission denial never blocks importing', async () => {
    const monitor = new FakeAutomaticScreenshotMonitor();
    monitor.state = {...monitor.state, notificationPermission: 'denied'};
    monitor.candidates = [makeCandidate()];
    const harness = createHarness({monitor});

    expect((await harness.coordinator.reconcile()).imported).toBe(1);
  });

  test.each(['partial', 'denied'] as const)('%s Android photo access cannot enable monitoring', async photoPermission => {
    const monitor = new FakeAutomaticScreenshotMonitor();
    monitor.state = {...monitor.state, enabled: false, photoPermission};
    const harness = createHarness({monitor});

    const result = await harness.coordinator.enable();

    expect(result.photoPermission).toBe(photoPermission);
    expect(monitor.enabledCalls).toEqual([]);
  });

  test('explicit disabling stops native monitoring and prevents later reconciliation', async () => {
    const monitor = new FakeAutomaticScreenshotMonitor();
    monitor.candidates = [makeCandidate()];
    const harness = createHarness({monitor, enabled: false});

    await harness.coordinator.configureFromPreference();
    await harness.coordinator.reconcile();

    expect(monitor.enabledCalls).toContain(false);
    expect(harness.importCalls).toHaveLength(0);
  });

  test('disabling during analysis discards the new private copy without adding a record', async () => {
    const monitor = new FakeAutomaticScreenshotMonitor();
    monitor.candidates = [makeCandidate()];
    let resolveImport!: (result: ScreenshotImportResult) => void;
    let started!: () => void;
    const hasStarted = new Promise<void>(resolve => { started = resolve; });
    const harness = createHarness({monitor, importBatch: async () => {
      started();
      return new Promise(resolve => { resolveImport = resolve; });
    }});
    const reconciliation = harness.coordinator.reconcile();
    await hasStarted;
    harness.setEnabled(false);
    await harness.coordinator.disable();
    const imported = makeItem();
    resolveImport(makeImportResult({imported: [imported]}));

    await reconciliation;

    expect(harness.added).toHaveLength(0);
    expect(harness.deletedFiles).toContain(imported.imageUri);
  });

  test('Undo during analysis cannot resurrect a tombstoned native entry', async () => {
    const monitor = new FakeAutomaticScreenshotMonitor();
    monitor.candidates = [makeCandidate()];
    let resolveImport!: (result: ScreenshotImportResult) => void;
    let started!: () => void;
    const hasStarted = new Promise<void>(resolve => { started = resolve; });
    const harness = createHarness({monitor, importBatch: async () => {
      started();
      return new Promise(resolve => { resolveImport = resolve; });
    }});
    const reconciliation = harness.coordinator.reconcile();
    await hasStarted;
    monitor.acknowledgeAccepted = false;
    const imported = makeItem();
    resolveImport(makeImportResult({imported: [imported]}));

    const result = await reconciliation;

    expect(result.imported).toBe(0);
    expect(harness.added).toHaveLength(0);
    expect(harness.deletedFiles).toContain(imported.imageUri);
    expect(monitor.acknowledged).toEqual([expect.objectContaining({token: 'ms-101'})]);
  });

  test('transient importer copy failure remains unacknowledged for a future reconciliation', async () => {
    const monitor = new FakeAutomaticScreenshotMonitor();
    const candidate = makeCandidate();
    monitor.candidates = [candidate];
    const harness = createHarness({monitor, importBatch: async inputs => ({
      imported: [], duplicates: [], analysisFallbacks: [], failures: [{input: inputs[0], reason: 'copy-failed'}],
    })});

    expect((await harness.coordinator.reconcile()).failures).toBe(1);
    expect(monitor.acknowledged).toHaveLength(0);
    expect(monitor.discarded).toHaveLength(0);
  });
});
