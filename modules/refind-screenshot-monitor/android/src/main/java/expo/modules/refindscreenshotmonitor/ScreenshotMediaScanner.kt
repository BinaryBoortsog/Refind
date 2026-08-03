package expo.modules.refindscreenshotmonitor

import android.content.ContentUris
import android.content.Context
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.security.DigestInputStream
import java.security.MessageDigest
import java.util.Locale
import kotlin.math.max

internal data class ScreenshotScanResult(val staged: List<ScreenshotEntry>, val shouldRetry: Boolean)

internal object ScreenshotMediaScanner {
  private const val OVERLAP_IDS = 50L

  fun collectionUri(): Uri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
    // Device screenshots are written to primary shared storage. Scoping the
    // cursor to one volume keeps MediaStore IDs monotonic and unambiguous.
    MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
  } else {
    MediaStore.Images.Media.EXTERNAL_CONTENT_URI
  }

  fun currentVersion(context: Context): String = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
    MediaStore.getVersion(context, MediaStore.VOLUME_EXTERNAL_PRIMARY).ifBlank {
      throw IOException("MediaStore version is unavailable")
    }
  } else {
    "legacy-primary"
  }

  fun latestMediaStoreId(context: Context): Long {
    if (ScreenshotPermissions.photoState(context) != ScreenshotPermissions.PHOTO_FULL) throw SecurityException("Full image access is required")
    val cursor = context.contentResolver.query(
      collectionUri(),
      arrayOf(MediaStore.Images.Media._ID),
      null,
      null,
      "${MediaStore.Images.Media._ID} DESC"
    ) ?: throw IOException("Could not establish the MediaStore baseline")
    return cursor.use { if (it.moveToFirst()) it.getLong(0) else 0L }
  }

  @Synchronized
  fun disable(context: Context) {
    ScreenshotMonitorStorage.disable(context)
  }

  @Synchronized
  fun clearHistory(context: Context) {
    ScreenshotMonitorStorage.clearHistory(context)
  }

  @Throws(IOException::class, SecurityException::class)
  @Synchronized
  fun scanAndStage(context: Context): ScreenshotScanResult {
    if (!ScreenshotMonitorStorage.isEnabled(context)) return ScreenshotScanResult(emptyList(), false)
    if (ScreenshotPermissions.photoState(context) != ScreenshotPermissions.PHOTO_FULL) return ScreenshotScanResult(emptyList(), false)
    val mediaStoreVersion = currentVersion(context)
    if (ScreenshotMonitorStorage.mediaStoreVersion(context) != mediaStoreVersion) {
      // IDs/generations are invalid after a provider database rebuild. Reset
      // the cursor and let the original enable timestamp reject old media.
      ScreenshotMonitorStorage.resetCursorForVersion(context, mediaStoreVersion)
    }
    val enabledAt = ScreenshotMonitorStorage.enabledAt(context)
    val baseline = ScreenshotMonitorStorage.baselineId(context)
    val floorId = max(baseline, ScreenshotMonitorStorage.cursorId(context) - OVERLAP_IDS)
    val deferredIds = ScreenshotMonitorStorage.deferredIds(context).sorted()
    val pathColumn = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) MediaStore.Images.Media.RELATIVE_PATH else MediaStore.Images.Media.DATA
    val projection = mutableListOf(
      MediaStore.Images.Media._ID,
      MediaStore.Images.Media.DISPLAY_NAME,
      MediaStore.Images.Media.MIME_TYPE,
      MediaStore.Images.Media.DATE_ADDED,
      MediaStore.Images.Media.DATE_TAKEN,
      MediaStore.Images.Media.SIZE,
      MediaStore.Images.Media.BUCKET_DISPLAY_NAME,
      pathColumn
    ).apply {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) add(MediaStore.Images.Media.IS_PENDING)
    }.toTypedArray()
    val staged = mutableListOf<ScreenshotEntry>()
    var highestSeen = ScreenshotMonitorStorage.cursorId(context)
    val stillDeferred = mutableSetOf<Long>()
    var copyFailure = false
    val placeholders = deferredIds.joinToString(",") { "?" }
    val selection = if (deferredIds.isEmpty()) {
      "${MediaStore.Images.Media._ID} > ?"
    } else {
      "(${MediaStore.Images.Media._ID} > ? OR ${MediaStore.Images.Media._ID} IN ($placeholders))"
    }
    val selectionArgs = (listOf(floorId) + deferredIds).map(Long::toString).toTypedArray()
    val queryCursor = context.contentResolver.query(
      collectionUri(),
      projection,
      selection,
      selectionArgs,
      "${MediaStore.Images.Media._ID} ASC"
    ) ?: throw IOException("MediaStore query returned no cursor")
    queryCursor.use { cursor ->
      val idIndex = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
      val nameIndex = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
      val mimeIndex = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.MIME_TYPE)
      val addedIndex = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_ADDED)
      val takenIndex = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_TAKEN)
      val sizeIndex = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.SIZE)
      val bucketIndex = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.BUCKET_DISPLAY_NAME)
      val pathIndex = cursor.getColumnIndexOrThrow(pathColumn)
      val pendingIndex = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) cursor.getColumnIndexOrThrow(MediaStore.Images.Media.IS_PENDING) else -1
      while (cursor.moveToNext()) {
        val id = cursor.getLong(idIndex)
        highestSeen = max(highestSeen, id)
        if (id <= baseline || ScreenshotMonitorStorage.hasMediaStoreId(context, mediaStoreVersion, id)) continue
        if (pendingIndex >= 0 && cursor.getInt(pendingIndex) != 0) {
          // Keep explicitly re-querying unresolved rows even if a large burst
          // moves the main cursor far beyond them.
          stillDeferred += id
          continue
        }
        val dateAdded = cursor.getLong(addedIndex) * 1000L
        val dateTaken = cursor.getLong(takenIndex).takeIf { it > 0L }
        if (dateAdded + 999L < enabledAt || (dateTaken != null && dateTaken < enabledAt)) continue
        val name = cursor.getString(nameIndex).orEmpty()
        val mime = cursor.getString(mimeIndex).orEmpty()
        val path = cursor.getString(pathIndex)
        val bucket = cursor.getString(bucketIndex)
        if (!mime.startsWith("image/") || !ScreenshotNameMatcher.isScreenshot(name, path, bucket)) continue
        val originalUri = ContentUris.withAppendedId(collectionUri(), id)
        val entry = try {
          stage(context, id, mediaStoreVersion, originalUri, name, mime, path, dateAdded, dateTaken, cursor.getLong(sizeIndex))
        } catch (error: SecurityException) {
          throw error
        } catch (_: Throwable) {
          // One temporarily unreadable row must not block later screenshots.
          stillDeferred += id
          copyFailure = true
          continue
        }
        ScreenshotMonitorStorage.addPending(context, entry)
        if (entry.state == ScreenshotEntry.STATE_PENDING) {
          staged += entry
          ScreenshotNotifications.showSaved(context, entry)
        }
      }
    }
    ScreenshotMonitorStorage.replaceDeferredIds(context, stillDeferred)
    ScreenshotMonitorStorage.updateCursor(context, highestSeen)
    if (staged.isNotEmpty()) ScreenshotMonitorRuntime.notifyChanged("media")
    return ScreenshotScanResult(staged, copyFailure)
  }

  private fun stage(
    context: Context,
    id: Long,
    mediaStoreVersion: String,
    source: Uri,
    displayName: String,
    mimeType: String,
    relativePath: String?,
    dateAdded: Long,
    dateTaken: Long?,
    reportedSize: Long
  ): ScreenshotEntry {
    val directory = File(context.filesDir, "refind/auto-import").apply { mkdirs() }
    val versionTag = Integer.toUnsignedString(mediaStoreVersion.hashCode(), 16)
    val token = "ms-$versionTag-$id"
    val extension = extensionFor(displayName, mimeType)
    val target = File(directory, "$token$extension")
    val digest = MessageDigest.getInstance("MD5")
    var copied = 0L
    try {
      val input = context.contentResolver.openInputStream(source) ?: throw IOException("MediaStore image is not ready")
      DigestInputStream(input, digest).use { sourceStream ->
        FileOutputStream(target).use { output -> copied = sourceStream.copyTo(output) }
      }
    } catch (error: Throwable) {
      target.delete()
      if (error is SecurityException) throw error
      throw IOException("Could not copy screenshot from MediaStore", error)
    }
    val fingerprint = "md5:${digest.digest().joinToString("") { "%02x".format(it) }}"
    val duplicate = ScreenshotMonitorStorage.knownFingerprints(context).contains(fingerprint)
    if (duplicate) target.delete()
    return ScreenshotEntry(
      token = token,
      mediaStoreId = id,
      mediaStoreVersion = mediaStoreVersion,
      originalUri = source.toString(),
      stagedUri = if (duplicate) "" else Uri.fromFile(target).toString(),
      displayName = displayName,
      mimeType = mimeType,
      relativePath = relativePath,
      dateAdded = dateAdded,
      dateTaken = dateTaken,
      fileSize = copied.takeIf { it > 0 } ?: reportedSize,
      fingerprint = fingerprint,
      notificationId = 62000 + (id % 100000).toInt(),
      state = if (duplicate) ScreenshotEntry.STATE_DISCARDED else ScreenshotEntry.STATE_PENDING
    )
  }

  private fun extensionFor(displayName: String, mimeType: String): String {
    val candidate = displayName.substringAfterLast('.', "").lowercase(Locale.ROOT)
    if (candidate.matches(Regex("[a-z0-9]{2,5}"))) return ".$candidate"
    return when (mimeType.lowercase(Locale.ROOT)) {
      "image/jpeg" -> ".jpg"
      "image/webp" -> ".webp"
      "image/heic" -> ".heic"
      "image/heif" -> ".heif"
      else -> ".png"
    }
  }
}
