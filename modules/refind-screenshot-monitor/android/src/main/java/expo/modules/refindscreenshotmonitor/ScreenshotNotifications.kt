package expo.modules.refindscreenshotmonitor

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

internal object ScreenshotNotifications {
  private const val CHANNEL_ID = "refind_screenshot_imports"
  const val EXTRA_ACTION = "refind_screenshot_action"
  const val EXTRA_TOKEN = "refind_screenshot_token"

  fun showSaved(context: Context, entry: ScreenshotEntry) {
    if (!canNotify(context)) return
    createChannel(context)
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      action = "${context.packageName}.AUTO_SCREENSHOT_ORGANIZE.${entry.token}"
      putExtra(EXTRA_ACTION, "organize")
      putExtra(EXTRA_TOKEN, entry.token)
    } ?: return
    val organizeIntent = PendingIntent.getActivity(
      context,
      entry.notificationId,
      launch,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val undoIntent = PendingIntent.getBroadcast(
      context,
      entry.notificationId,
      Intent(context, ScreenshotUndoReceiver::class.java).apply {
        action = "${context.packageName}.AUTO_SCREENSHOT_UNDO.${entry.token}"
        putExtra(EXTRA_TOKEN, entry.token)
      },
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val notification = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_refind_notification)
      .setContentTitle("Screenshot saved to ReFind")
      .setContentText("Open your Inbox to organize it.")
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .setCategory(NotificationCompat.CATEGORY_STATUS)
      .setAutoCancel(true)
      .setContentIntent(organizeIntent)
      .addAction(0, "Organize", organizeIntent)
      .addAction(0, "Undo", undoIntent)
      .build()
    NotificationManagerCompat.from(context).notify(entry.notificationId, notification)
  }

  private fun canNotify(context: Context): Boolean {
    if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return false
    return Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
  }

  private fun createChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, "Automatic screenshot imports", NotificationManager.IMPORTANCE_DEFAULT))
  }
}
