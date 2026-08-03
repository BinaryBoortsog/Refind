package expo.modules.refindscreenshotmonitor

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class ScreenshotUndoReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val token = intent.getStringExtra(ScreenshotNotifications.EXTRA_TOKEN) ?: return
    ScreenshotMonitorStorage.undo(context.applicationContext, token)
    ScreenshotMonitorRuntime.notifyChanged("undo")
  }
}
