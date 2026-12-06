package expo.modules.refindscreenshotmonitor

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationManagerCompat

class ScreenshotUndoReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val token = intent.getStringExtra(ScreenshotNotifications.EXTRA_TOKEN) ?: return
    val notificationId = intent.getIntExtra(ScreenshotNotifications.EXTRA_NOTIFICATION_ID, -1)
    if (notificationId >= 0) {
      NotificationManagerCompat.from(context.applicationContext).cancel(notificationId)
    }
    ScreenshotMonitorStorage.undo(context.applicationContext, token)
    ScreenshotMonitorRuntime.notifyChanged("undo")
  }
}
