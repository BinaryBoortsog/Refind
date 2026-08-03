package expo.modules.refindscreenshotmonitor

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

internal object ScreenshotPermissions {
  const val PHOTO_FULL = "full"
  const val PHOTO_PARTIAL = "partial"
  const val PHOTO_DENIED = "denied"

  fun photoState(context: Context): String = when {
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && granted(context, Manifest.permission.READ_MEDIA_IMAGES) -> PHOTO_FULL
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && granted(context, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) -> PHOTO_PARTIAL
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && granted(context, Manifest.permission.READ_MEDIA_IMAGES) -> PHOTO_FULL
    Build.VERSION.SDK_INT <= Build.VERSION_CODES.S_V2 && granted(context, Manifest.permission.READ_EXTERNAL_STORAGE) -> PHOTO_FULL
    else -> PHOTO_DENIED
  }

  fun notificationState(context: Context): String {
    if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return "denied"
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return "granted"
    if (granted(context, Manifest.permission.POST_NOTIFICATIONS)) return "granted"
    return if (ScreenshotMonitorStorage.notificationWasRequested(context)) "denied" else "not-requested"
  }

  fun runtimePermissions(): Array<String> = when {
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE -> arrayOf(
      Manifest.permission.READ_MEDIA_IMAGES,
      Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED,
      Manifest.permission.POST_NOTIFICATIONS
    )
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> arrayOf(
      Manifest.permission.READ_MEDIA_IMAGES,
      Manifest.permission.POST_NOTIFICATIONS
    )
    else -> arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
  }

  private fun granted(context: Context, permission: String) =
    ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED
}
