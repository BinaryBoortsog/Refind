package expo.modules.refindscreenshotmonitor

import android.content.Context
import android.database.ContentObserver
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequest
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

internal object ScreenshotMonitorRuntime {
  private const val IMMEDIATE_WORK = "refind-screenshot-scan"
  private const val WATCH_A = "refind-screenshot-watch-a"
  private const val WATCH_B = "refind-screenshot-watch-b"
  private const val PERIODIC_WORK = "refind-screenshot-reconcile"
  private var observer: ContentObserver? = null
  private var appContext: Context? = null
  private var changeListener: ((String) -> Unit)? = null
  private val mainHandler = Handler(Looper.getMainLooper())

  fun attach(context: Context, listener: (String) -> Unit) {
    appContext = context.applicationContext
    changeListener = listener
    if (ScreenshotMonitorStorage.isEnabled(context) && ScreenshotPermissions.photoState(context) == ScreenshotPermissions.PHOTO_FULL) start(context)
  }

  fun detachListener() {
    changeListener = null
  }

  fun start(context: Context) {
    val application = context.applicationContext
    appContext = application
    if (observer == null) {
      observer = object : ContentObserver(mainHandler) {
        override fun onChange(selfChange: Boolean, uri: Uri?) {
          enqueueImmediateScan(application)
        }
      }.also {
        application.contentResolver.registerContentObserver(ScreenshotMediaScanner.collectionUri(), true, it)
      }
    }
    scheduleWatch(application, ScreenshotMonitorStorage.watchSlot(application), ExistingWorkPolicy.KEEP)
    val periodic = PeriodicWorkRequest.Builder(ScreenshotScanWorker::class.java, 15, TimeUnit.MINUTES)
      .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 10, TimeUnit.SECONDS)
      .build()
    WorkManager.getInstance(application).enqueueUniquePeriodicWork(PERIODIC_WORK, ExistingPeriodicWorkPolicy.KEEP, periodic)
  }

  fun stop(context: Context) {
    observer?.let { runCatching { context.applicationContext.contentResolver.unregisterContentObserver(it) } }
    observer = null
    WorkManager.getInstance(context.applicationContext).cancelUniqueWork(IMMEDIATE_WORK)
    WorkManager.getInstance(context.applicationContext).cancelUniqueWork(WATCH_A)
    WorkManager.getInstance(context.applicationContext).cancelUniqueWork(WATCH_B)
    WorkManager.getInstance(context.applicationContext).cancelUniqueWork(PERIODIC_WORK)
  }

  fun enqueueImmediateScan(context: Context) {
    if (!ScreenshotMonitorStorage.isEnabled(context)) return
    val request = OneTimeWorkRequest.Builder(ScreenshotScanWorker::class.java)
      .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 10, TimeUnit.SECONDS)
      .build()
    WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(IMMEDIATE_WORK, ExistingWorkPolicy.APPEND_OR_REPLACE, request)
  }

  fun scheduleWatch(context: Context, slot: Int, policy: ExistingWorkPolicy = ExistingWorkPolicy.KEEP) {
    if (!ScreenshotMonitorStorage.isEnabled(context) || ScreenshotPermissions.photoState(context) != ScreenshotPermissions.PHOTO_FULL) return
    val normalizedSlot = slot and 1
    val constraints = Constraints.Builder()
      .addContentUriTrigger(ScreenshotMediaScanner.collectionUri(), true)
      .setTriggerContentUpdateDelay(1, TimeUnit.SECONDS)
      .setTriggerContentMaxDelay(5, TimeUnit.SECONDS)
      .build()
    val data = Data.Builder().putInt(ScreenshotWatchWorker.INPUT_SLOT, normalizedSlot).build()
    val request = OneTimeWorkRequest.Builder(ScreenshotWatchWorker::class.java)
      .setInputData(data)
      .setConstraints(constraints)
      .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 10, TimeUnit.SECONDS)
      .build()
    ScreenshotMonitorStorage.setWatchSlot(context, normalizedSlot)
    WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(if (normalizedSlot == 0) WATCH_A else WATCH_B, policy, request)
  }

  fun notifyChanged(reason: String) {
    mainHandler.post { changeListener?.invoke(reason) }
  }
}
