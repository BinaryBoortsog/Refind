package expo.modules.refindscreenshotmonitor

import android.content.Context
import androidx.core.app.NotificationManagerCompat
import org.json.JSONArray
import java.io.File

internal object ScreenshotMonitorStorage {
  private const val PREFS = "refind_screenshot_monitor"
  private const val KEY_ENABLED = "enabled"
  private const val KEY_ENABLED_AT = "enabled_at"
  private const val KEY_BASELINE_ID = "baseline_id"
  private const val KEY_CURSOR_ID = "cursor_id"
  private const val KEY_MEDIASTORE_VERSION = "mediastore_version"
  private const val KEY_DEFERRED_IDS = "deferred_ids"
  private const val KEY_WATCH_SLOT = "watch_slot"
  private const val KEY_NOTIFICATION_REQUESTED = "notification_requested"
  private const val KEY_ENTRIES = "entries"
  private const val KEY_ACTIONS = "actions"
  private const val KEY_FINGERPRINTS = "fingerprints"

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun isEnabled(context: Context) = prefs(context).getBoolean(KEY_ENABLED, false)
  fun enabledAt(context: Context) = prefs(context).getLong(KEY_ENABLED_AT, 0L)
  fun baselineId(context: Context) = prefs(context).getLong(KEY_BASELINE_ID, 0L)
  fun cursorId(context: Context) = prefs(context).getLong(KEY_CURSOR_ID, baselineId(context))
  fun mediaStoreVersion(context: Context) = prefs(context).getString(KEY_MEDIASTORE_VERSION, null)
  fun watchSlot(context: Context) = prefs(context).getInt(KEY_WATCH_SLOT, 0)
  fun notificationWasRequested(context: Context) = prefs(context).getBoolean(KEY_NOTIFICATION_REQUESTED, false)

  fun markNotificationRequested(context: Context) {
    prefs(context).edit().putBoolean(KEY_NOTIFICATION_REQUESTED, true).apply()
  }

  @Synchronized
  fun enable(context: Context, enabledAt: Long, baselineId: Long, mediaStoreVersion: String) {
    prefs(context).edit()
      .putBoolean(KEY_ENABLED, true)
      .putLong(KEY_ENABLED_AT, enabledAt)
      .putLong(KEY_BASELINE_ID, baselineId)
      .putLong(KEY_CURSOR_ID, baselineId)
      .putString(KEY_MEDIASTORE_VERSION, mediaStoreVersion)
      .remove(KEY_DEFERRED_IDS)
      .putInt(KEY_WATCH_SLOT, 0)
      .apply()
  }

  @Synchronized
  fun disable(context: Context) {
    val entries = readEntries(context)
    val kept = entries.map { entry ->
      if (entry.state == ScreenshotEntry.STATE_PENDING) {
        deletePrivateFile(context, entry.stagedUri)
        NotificationManagerCompat.from(context).cancel(entry.notificationId)
        entry.copy(state = ScreenshotEntry.STATE_DISCARDED)
      } else entry
    }
    writeEntries(context, kept)
    prefs(context).edit().putBoolean(KEY_ENABLED, false).remove(KEY_ENABLED_AT).apply()
  }

  fun updateCursor(context: Context, cursorId: Long) {
    if (cursorId > this.cursorId(context)) prefs(context).edit().putLong(KEY_CURSOR_ID, cursorId).apply()
  }

  @Synchronized
  fun resetCursorForVersion(context: Context, mediaStoreVersion: String) {
    prefs(context).edit()
      .putString(KEY_MEDIASTORE_VERSION, mediaStoreVersion)
      .putLong(KEY_BASELINE_ID, 0L)
      .putLong(KEY_CURSOR_ID, 0L)
      .remove(KEY_DEFERRED_IDS)
      .commit()
  }

  fun deferredIds(context: Context): Set<Long> =
    prefs(context).getStringSet(KEY_DEFERRED_IDS, emptySet()).orEmpty().mapNotNull(String::toLongOrNull).toSet()

  fun replaceDeferredIds(context: Context, ids: Collection<Long>) {
    prefs(context).edit().putStringSet(KEY_DEFERRED_IDS, ids.map(Long::toString).toSet()).commit()
  }

  fun setWatchSlot(context: Context, slot: Int) {
    prefs(context).edit().putInt(KEY_WATCH_SLOT, slot).apply()
  }

  fun knownFingerprints(context: Context): Set<String> = prefs(context).getStringSet(KEY_FINGERPRINTS, emptySet())?.toSet().orEmpty()

  fun syncFingerprints(context: Context, values: Collection<String>) {
    prefs(context).edit().putStringSet(KEY_FINGERPRINTS, values.filter(String::isNotBlank).toSet()).apply()
  }

  @Synchronized
  fun clearHistory(context: Context) {
    readEntries(context).forEach { entry ->
      deletePrivateFile(context, entry.stagedUri)
      deletePrivateFile(context, entry.finalUri)
      NotificationManagerCompat.from(context).cancel(entry.notificationId)
    }
    prefs(context).edit().clear().commit()
  }

  @Synchronized
  fun hasMediaStoreId(context: Context, version: String, id: Long): Boolean =
    readEntries(context).any { it.mediaStoreVersion == version && it.mediaStoreId == id }

  @Synchronized
  fun addPending(context: Context, entry: ScreenshotEntry) {
    val entries = readEntries(context)
    if (entries.any { it.mediaStoreVersion == entry.mediaStoreVersion && it.mediaStoreId == entry.mediaStoreId }) return
    writeEntries(context, entries + entry)
  }

  @Synchronized
  fun pending(context: Context): List<ScreenshotEntry> {
    val known = knownFingerprints(context)
    return readEntries(context).filter { entry ->
      entry.state == ScreenshotEntry.STATE_PENDING ||
        (entry.state == ScreenshotEntry.STATE_IMPORTED && entry.fingerprint !in known && privateFileExists(context, entry.finalUri))
    }
  }

  @Synchronized
  fun acknowledge(context: Context, token: String, screenshotId: String, finalUri: String): Boolean {
    var accepted = false
    val entries = readEntries(context).map { entry ->
      if (entry.token == token) {
        if (entry.state == ScreenshotEntry.STATE_PENDING || entry.state == ScreenshotEntry.STATE_IMPORTED) {
          accepted = true
          if (entry.stagedUri != finalUri) deletePrivateFile(context, entry.stagedUri)
          if (entry.state == ScreenshotEntry.STATE_IMPORTED && entry.finalUri != finalUri) deletePrivateFile(context, entry.finalUri)
          entry.copy(state = ScreenshotEntry.STATE_IMPORTED, screenshotId = screenshotId, finalUri = finalUri)
        } else {
          // The caller may already have copied into final private storage
          // before learning that Undo/disable won the race.
          deletePrivateFile(context, finalUri)
          entry
        }
      } else entry
    }
    writeEntries(context, entries)
    return accepted
  }

  @Synchronized
  fun discard(context: Context, token: String) {
    val entries = readEntries(context).map { entry ->
      if (entry.token == token) {
        deletePrivateFile(context, entry.stagedUri)
        NotificationManagerCompat.from(context).cancel(entry.notificationId)
        entry.copy(state = ScreenshotEntry.STATE_DISCARDED)
      } else entry
    }
    writeEntries(context, entries)
  }

  @Synchronized
  fun undo(context: Context, token: String) {
    var screenshotId: String? = null
    var notificationId: Int? = null
    val entries = readEntries(context).map { entry ->
      if (entry.token == token) {
        screenshotId = entry.screenshotId
        notificationId = entry.notificationId
        deletePrivateFile(context, entry.finalUri ?: entry.stagedUri)
        entry.copy(state = ScreenshotEntry.STATE_UNDONE)
      } else entry
    }
    writeEntries(context, entries)
    notificationId?.let { NotificationManagerCompat.from(context).cancel(it) }
    enqueueAction(context, ScreenshotAction("undo", token, screenshotId))
  }

  @Synchronized
  fun enqueueAction(context: Context, action: ScreenshotAction) {
    val actions = readActions(context)
    if (actions.none { it.type == action.type && it.token == action.token }) writeActions(context, actions + action)
  }

  @Synchronized
  fun consumeActions(context: Context): List<ScreenshotAction> {
    val result = readActions(context)
    writeActions(context, emptyList())
    return result
  }

  @Synchronized
  fun importedScreenshotId(context: Context, token: String): String? = readEntries(context).find { it.token == token }?.screenshotId

  private fun readEntries(context: Context): List<ScreenshotEntry> = runCatching {
    val array = JSONArray(prefs(context).getString(KEY_ENTRIES, "[]"))
    List(array.length()) { ScreenshotEntry.fromJson(array.getJSONObject(it)) }
  }.getOrDefault(emptyList())

  private fun writeEntries(context: Context, entries: List<ScreenshotEntry>) {
    val array = JSONArray()
    entries.forEach { array.put(it.toJson()) }
    prefs(context).edit().putString(KEY_ENTRIES, array.toString()).commit()
  }

  private fun readActions(context: Context): List<ScreenshotAction> = runCatching {
    val array = JSONArray(prefs(context).getString(KEY_ACTIONS, "[]"))
    List(array.length()) { ScreenshotAction.fromJson(array.getJSONObject(it)) }
  }.getOrDefault(emptyList())

  private fun writeActions(context: Context, actions: List<ScreenshotAction>) {
    val array = JSONArray()
    actions.forEach { array.put(it.toJson()) }
    prefs(context).edit().putString(KEY_ACTIONS, array.toString()).commit()
  }

  private fun deletePrivateFile(context: Context, uri: String?) {
    val path = privateFileForUri(uri) ?: return
    runCatching {
      val target = File(path).canonicalFile
      val roots = privateRoots(context)
      if (roots.any { root -> target.path.startsWith(root.path + File.separator) }) target.delete()
    }
  }

  private fun privateFileExists(context: Context, uri: String?): Boolean {
    val path = privateFileForUri(uri) ?: return false
    return runCatching {
      val target = File(path).canonicalFile
      val roots = privateRoots(context)
      target.exists() && roots.any { root -> target.path.startsWith(root.path + File.separator) }
    }.getOrDefault(false)
  }

  private fun privateRoots(context: Context) = listOf(
    File(context.filesDir, "refind/auto-import").canonicalFile,
    File(context.filesDir, "refind/screenshots").canonicalFile,
    File(context.cacheDir, "refind/auto-import").canonicalFile,
    File(context.cacheDir, "refind/screenshots").canonicalFile
  )
}
