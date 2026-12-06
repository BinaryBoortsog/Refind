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
  const val EXTRA_NOTIFICATION_ID = "refind_screenshot_notification_id"

  fun showSaved(context: Context, entry: ScreenshotEntry) {
    if (!canNotify(context)) return
    createChannel(context)
    val saveLaunch = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      action = "${context.packageName}.AUTO_SCREENSHOT_ORGANIZE.${entry.token}"
      putExtra(EXTRA_ACTION, "organize")
      putExtra(EXTRA_TOKEN, entry.token)
    } ?: return
    val saveIntent = PendingIntent.getActivity(
      context,
      entry.notificationId,
      saveLaunch,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val folderLaunch = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      action = "${context.packageName}.AUTO_SCREENSHOT_FOLDER.${entry.token}"
      putExtra(EXTRA_ACTION, "choose-folder")
      putExtra(EXTRA_TOKEN, entry.token)
    } ?: return
    val chooseFolderIntent = PendingIntent.getActivity(
      context,
      entry.notificationId + 1_000_000,
      folderLaunch,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val ignoreIntent = PendingIntent.getBroadcast(
      context,
      entry.notificationId + 2_000_000,
      Intent(context, ScreenshotUndoReceiver::class.java).apply {
        action = "${context.packageName}.AUTO_SCREENSHOT_UNDO.${entry.token}"
        putExtra(EXTRA_TOKEN, entry.token)
        putExtra(EXTRA_NOTIFICATION_ID, entry.notificationId)
      },
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val notification = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_refind_notification)
      .setContentTitle("Screenshot saved to ReFind")
      .setContentText("Save to ReFind, pick a folder, or ignore.")
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .setCategory(NotificationCompat.CATEGORY_STATUS)
      .setAutoCancel(true)
      .setContentIntent(saveIntent)
      .addAction(0, "Save", saveIntent)
      .addAction(0, "Choose Folder", chooseFolderIntent)
      .addAction(0, "Ignore", ignoreIntent)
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
