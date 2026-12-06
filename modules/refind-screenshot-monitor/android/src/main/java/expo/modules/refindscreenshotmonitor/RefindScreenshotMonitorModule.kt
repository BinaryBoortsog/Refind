package expo.modules.refindscreenshotmonitor

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class RefindScreenshotMonitorModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("RefindScreenshotMonitor")

    Events("onChange")

    OnCreate {
      ScreenshotMonitorRuntime.attach(context) { reason -> sendEvent("onChange", mapOf("reason" to reason)) }
      captureOrganizeIntent()
    }

    OnDestroy {
      ScreenshotMonitorRuntime.detachListener()
    }

    OnNewIntent {
      captureOrganizeIntent()
    }

    OnActivityEntersForeground {
      captureOrganizeIntent()
      if (ScreenshotMonitorStorage.isEnabled(context) && ScreenshotPermissions.photoState(context) == ScreenshotPermissions.PHOTO_FULL) {
        ScreenshotMonitorRuntime.start(context)
      } else if (ScreenshotMonitorStorage.isEnabled(context)) {
        ScreenshotMonitorRuntime.stop(context)
      }
    }

    AsyncFunction("getState") {
      stateMap()
    }

    AsyncFunction("requestPermissions") { promise: Promise ->
      val manager = appContext.permissions
      val requested = ScreenshotPermissions.runtimePermissions()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && requested.contains(Manifest.permission.POST_NOTIFICATIONS)) {
        ScreenshotMonitorStorage.markNotificationRequested(context)
      }
      if (requested.isNotEmpty() && manager != null) {
        manager.askForPermissions({ promise.resolve(stateMap()) }, *requested)
      } else promise.resolve(stateMap())
    }

    AsyncFunction("setEnabled") { enabled: Boolean ->
      if (enabled) {
        if (ScreenshotPermissions.photoState(context) == ScreenshotPermissions.PHOTO_FULL) {
          if (!ScreenshotMonitorStorage.isEnabled(context)) {
            val mediaStoreVersion = ScreenshotMediaScanner.currentVersion(context)
            val baseline = ScreenshotMediaScanner.latestMediaStoreId(context)
            ScreenshotMonitorStorage.enable(context, System.currentTimeMillis(), baseline, mediaStoreVersion)
          }
          ScreenshotMonitorRuntime.start(context)
        }
      } else {
        ScreenshotMonitorRuntime.stop(context)
        ScreenshotMediaScanner.disable(context)
      }
      stateMap()
    }

    AsyncFunction("reconcile") {
      captureOrganizeIntent()
      ScreenshotMediaScanner.scanAndStage(context)
      pendingMaps()
    }

    AsyncFunction("getPendingImports") {
      pendingMaps()
    }

    AsyncFunction("acknowledgeImport") { token: String, screenshotId: String, imageUri: String ->
      ScreenshotMonitorStorage.acknowledge(context, token, screenshotId, imageUri)
    }

    AsyncFunction("discardImport") { token: String ->
      ScreenshotMonitorStorage.discard(context, token)
    }

    AsyncFunction("consumeNotificationActions") {
      captureOrganizeIntent()
      ScreenshotMonitorStorage.consumeActions(context).map(ScreenshotAction::toMap)
    }

    AsyncFunction("syncFingerprints") { fingerprints: List<String> ->
      ScreenshotMonitorStorage.syncFingerprints(context, fingerprints)
    }

    AsyncFunction("clearHistory") {
      ScreenshotMonitorRuntime.stop(context)
      ScreenshotMediaScanner.clearHistory(context)
    }

    AsyncFunction("recognizeText") { uri: String, promise: Promise ->
      ScreenshotTextRecognizer.recognize(context, uri, promise)
    }

    AsyncFunction("copyText") { text: String ->
      val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return@AsyncFunction false
      clipboard.setPrimaryClip(ClipData.newPlainText("ReFind", text))
      true
    }
  }

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is unavailable" }.applicationContext

  private fun stateMap(): Map<String, Any?> = mapOf(
    "supported" to true,
    "enabled" to ScreenshotMonitorStorage.isEnabled(context),
    "enabledAt" to ScreenshotMonitorStorage.enabledAt(context).takeIf { it > 0 },
    "photoPermission" to ScreenshotPermissions.photoState(context),
    "notificationPermission" to ScreenshotPermissions.notificationState(context)
  )

  private fun pendingMaps() = ScreenshotMonitorStorage.pending(context).map(ScreenshotEntry::toPendingMap)

  private fun captureOrganizeIntent() {
    val intent = appContext.currentActivity?.intent ?: return
    val action = intent.getStringExtra(ScreenshotNotifications.EXTRA_ACTION) ?: return
    if (action != "organize" && action != "choose-folder") return
    val token = intent.getStringExtra(ScreenshotNotifications.EXTRA_TOKEN) ?: return
    ScreenshotMonitorStorage.enqueueAction(
      context,
      ScreenshotAction(action, token, ScreenshotMonitorStorage.importedScreenshotId(context, token))
    )
    intent.removeExtra(ScreenshotNotifications.EXTRA_ACTION)
    intent.removeExtra(ScreenshotNotifications.EXTRA_TOKEN)
    ScreenshotMonitorRuntime.notifyChanged(action)
  }
}
