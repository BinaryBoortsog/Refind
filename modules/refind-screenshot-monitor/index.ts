// Re-export the native module. On web, it will be resolved to RefindScreenshotMonitorModule.web.ts
// and on native platforms to RefindScreenshotMonitorModule.ts
export { default } from './src/RefindScreenshotMonitorModule';
export * from './src/RefindScreenshotMonitor.types';
