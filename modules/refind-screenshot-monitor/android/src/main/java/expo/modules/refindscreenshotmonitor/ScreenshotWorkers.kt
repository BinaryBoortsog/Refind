package expo.modules.refindscreenshotmonitor

import android.content.Context
import androidx.work.ExistingWorkPolicy
import androidx.work.Worker
import androidx.work.WorkerParameters

internal class ScreenshotScanWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  override fun doWork(): Result {
    if (!ScreenshotMonitorStorage.isEnabled(applicationContext)) return Result.success()
    return try {
      val scan = ScreenshotMediaScanner.scanAndStage(applicationContext)
      if (scan.shouldRetry && shouldRetryScreenshotWork(runAttemptCount)) Result.retry() else Result.success()
    } catch (_: SecurityException) {
      Result.success()
    } catch (_: Throwable) {
      if (shouldRetryScreenshotWork(runAttemptCount)) Result.retry() else Result.failure()
    }
  }
}

internal class ScreenshotWatchWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  override fun doWork(): Result {
    if (!ScreenshotMonitorStorage.isEnabled(applicationContext)) return Result.success()
    val slot = inputData.getInt(INPUT_SLOT, 0)
    return try {
      val scan = ScreenshotMediaScanner.scanAndStage(applicationContext)
      if (scan.shouldRetry && shouldRetryScreenshotWork(runAttemptCount)) return Result.retry()
      ScreenshotMonitorRuntime.scheduleWatch(applicationContext, 1 - slot, ExistingWorkPolicy.REPLACE)
      Result.success()
    } catch (_: SecurityException) {
      ScreenshotMonitorRuntime.scheduleWatch(applicationContext, 1 - slot, ExistingWorkPolicy.REPLACE)
      Result.success()
    } catch (_: Throwable) {
      if (shouldRetryScreenshotWork(runAttemptCount)) Result.retry() else {
        ScreenshotMonitorRuntime.scheduleWatch(applicationContext, 1 - slot, ExistingWorkPolicy.REPLACE)
        Result.failure()
      }
    }
  }

  companion object {
    const val INPUT_SLOT = "watch_slot"
  }
}
