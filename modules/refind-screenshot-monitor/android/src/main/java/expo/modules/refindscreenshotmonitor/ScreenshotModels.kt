package expo.modules.refindscreenshotmonitor

import android.net.Uri
import org.json.JSONObject
import java.util.Locale

internal object ScreenshotNameMatcher {
  private val fileNamePattern = Regex("^(screenshot|screen[ _-]?shot|screencapture|스크린샷)(?:[ _\\-(]|\\d|$).*", RegexOption.IGNORE_CASE)
  private val screenshotDirectories = setOf("screenshots", "screenshot", "screen_shot", "screen-shot", "screen shot", "스크린샷")

  fun isScreenshot(displayName: String?, relativePath: String?, bucketName: String?): Boolean {
    val baseName = displayName.orEmpty().substringBeforeLast('.').trim()
    if (fileNamePattern.matches(baseName)) return true
    return listOf(relativePath, bucketName).any { value ->
      value.orEmpty()
        .replace('\\', '/')
        .lowercase(Locale.ROOT)
        .split('/')
        .map(String::trim)
        .any(screenshotDirectories::contains)
    }
  }
}

internal data class ScreenshotEntry(
  val token: String,
  val mediaStoreId: Long,
  val mediaStoreVersion: String,
  val originalUri: String,
  val stagedUri: String,
  val displayName: String,
  val mimeType: String,
  val relativePath: String?,
  val dateAdded: Long,
  val dateTaken: Long?,
  val fileSize: Long,
  val fingerprint: String,
  val notificationId: Int,
  val state: String = STATE_PENDING,
  val screenshotId: String? = null,
  val finalUri: String? = null,
  val createdAt: Long = System.currentTimeMillis()
) {
  fun toJson() = JSONObject().apply {
    put("token", token)
    put("mediaStoreId", mediaStoreId)
    put("mediaStoreVersion", mediaStoreVersion)
    put("originalUri", originalUri)
    put("stagedUri", stagedUri)
    put("displayName", displayName)
    put("mimeType", mimeType)
    put("relativePath", relativePath)
    put("dateAdded", dateAdded)
    put("dateTaken", dateTaken)
    put("fileSize", fileSize)
    put("fingerprint", fingerprint)
    put("notificationId", notificationId)
    put("state", state)
    put("screenshotId", screenshotId)
    put("finalUri", finalUri)
    put("createdAt", createdAt)
  }

  fun toPendingMap(): Map<String, Any?> = mapOf(
    "token" to token,
    "mediaStoreId" to mediaStoreId.toString(),
    "uri" to (if (state == STATE_IMPORTED) finalUri ?: stagedUri else stagedUri),
    "originalUri" to originalUri,
    "displayName" to displayName,
    "mimeType" to mimeType,
    "relativePath" to relativePath,
    "dateAdded" to dateAdded,
    "dateTaken" to dateTaken,
    "fileSize" to fileSize,
    "fingerprint" to fingerprint
  )

  companion object {
    const val STATE_PENDING = "pending"
    const val STATE_IMPORTED = "imported"
    const val STATE_DISCARDED = "discarded"
    const val STATE_UNDONE = "undone"

    fun fromJson(json: JSONObject) = ScreenshotEntry(
      token = json.getString("token"),
      mediaStoreId = json.getLong("mediaStoreId"),
      mediaStoreVersion = json.optString("mediaStoreVersion", "legacy"),
      originalUri = json.getString("originalUri"),
      stagedUri = json.optString("stagedUri"),
      displayName = json.optString("displayName"),
      mimeType = json.optString("mimeType", "image/png"),
      relativePath = json.optNullableString("relativePath"),
      dateAdded = json.optLong("dateAdded"),
      dateTaken = json.optNullableLong("dateTaken"),
      fileSize = json.optLong("fileSize"),
      fingerprint = json.optString("fingerprint"),
      notificationId = json.optInt("notificationId"),
      state = json.optString("state", STATE_PENDING),
      screenshotId = json.optNullableString("screenshotId"),
      finalUri = json.optNullableString("finalUri"),
      createdAt = json.optLong("createdAt", System.currentTimeMillis())
    )
  }
}

internal data class ScreenshotAction(val type: String, val token: String, val screenshotId: String? = null) {
  fun toJson() = JSONObject().apply {
    put("type", type)
    put("token", token)
    put("screenshotId", screenshotId)
  }

  fun toMap(): Map<String, Any?> = mapOf("type" to type, "token" to token, "screenshotId" to screenshotId)

  companion object {
    fun fromJson(json: JSONObject) = ScreenshotAction(
      json.getString("type"),
      json.getString("token"),
      json.optNullableString("screenshotId")
    )
  }
}

internal fun JSONObject.optNullableString(key: String): String? =
  if (!has(key) || isNull(key)) null else optString(key).takeIf(String::isNotBlank)

internal fun JSONObject.optNullableLong(key: String): Long? =
  if (!has(key) || isNull(key)) null else optLong(key).takeIf { it > 0 }

internal fun privateFileForUri(uri: String?) = uri?.let {
  runCatching { Uri.parse(it) }.getOrNull()?.takeIf { parsed -> parsed.scheme == "file" }?.path
}
