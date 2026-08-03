package expo.modules.refindscreenshotmonitor

internal fun shouldRetryScreenshotWork(runAttemptCount: Int) = runAttemptCount < 4
