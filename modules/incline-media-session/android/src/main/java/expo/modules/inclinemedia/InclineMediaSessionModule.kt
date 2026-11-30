package expo.modules.inclinemedia

import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream

/**
 * Music mini-bar (WORK-QUEUE Build 4): reads the phone's active media
 * session (title, artist, art, play state) and sends play/pause/skip to it.
 *
 * Needs notification access for [MediaListenerService]; without it every
 * read returns null and nothing is watched. All session work runs on one
 * background thread; JS gets a coalesced `onChange` per burst of updates.
 */
class InclineMediaSessionModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val listenerComponent: ComponentName
    get() = ComponentName(context, MediaListenerService::class.java)

  private var thread: HandlerThread? = null
  private var handler: Handler? = null
  private var manager: MediaSessionManager? = null
  @Volatile
  private var watching = false
  private val controllers = mutableListOf<MediaController>()

  @Volatile
  private var current: MediaController? = null

  @Volatile
  private var latest: Map<String, Any?>? = null

  private val sessionsListener = MediaSessionManager.OnActiveSessionsChangedListener { list ->
    attach(list.orEmpty())
  }

  private val controllerCallback = object : MediaController.Callback() {
    override fun onPlaybackStateChanged(state: PlaybackState?) = scheduleEmit()
    override fun onMetadataChanged(metadata: MediaMetadata?) = scheduleEmit()
    override fun onSessionDestroyed() = scheduleEmit()
  }

  private val emitRunnable = Runnable { emit() }

  override fun definition() = ModuleDefinition {
    Name("InclineMediaSession")

    Events("onChange")

    /** True when the user has granted notification access to this app. */
    Function("hasAccess") { hasAccess() }

    /** Opens the system notification-access screen (this app's page where Android has one). */
    Function("openAccessSettings") { openAccessSettings() }

    /** The current snapshot, or null (no access, nothing playing, not watching yet). */
    Function("getNowPlaying") { latest }

    /** Re-attaches after access changes (granted or revoked) while watching. */
    Function("refresh") {
      if (watching) post { startWatching() }
    }

    Function("play") { current?.transportControls?.play() }
    Function("pause") { current?.transportControls?.pause() }
    Function("next") { current?.transportControls?.skipToNext() }
    Function("previous") { current?.transportControls?.skipToPrevious() }

    OnStartObserving {
      watching = true
      post { startWatching() }
    }

    OnStopObserving {
      watching = false
      post { stopWatching() }
    }

    OnDestroy {
      watching = false
      val t = thread
      handler?.post {
        stopWatching()
        t?.quitSafely()
      }
      thread = null
      handler = null
    }
  }

  // --- access ---------------------------------------------------------------

  private fun hasAccess(): Boolean {
    val flat = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners") ?: return false
    val pkg = context.packageName
    return flat.split(':').any { ComponentName.unflattenFromString(it)?.packageName == pkg }
  }

  private fun openAccessSettings() {
    val activity = appContext.currentActivity
    val launcher: Context = activity ?: context
    val flags = if (activity == null) Intent.FLAG_ACTIVITY_NEW_TASK else 0
    // Android 11+ can open this app's own toggle; some OEM builds lack that
    // screen, so fall back to the full list.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val detail = Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
        .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, listenerComponent.flattenToString())
        .addFlags(flags)
      try {
        launcher.startActivity(detail)
        return
      } catch (_: ActivityNotFoundException) {
      } catch (_: SecurityException) {
      }
    }
    launcher.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(flags))
  }

  // --- watching (session thread only) ---------------------------------------

  private fun post(block: () -> Unit) {
    val h = handler ?: HandlerThread("incline-media-session").let { t ->
      t.start()
      thread = t
      Handler(t.looper).also { handler = it }
    }
    h.post(block)
  }

  private fun startWatching() {
    stopWatching()
    if (!watching) return
    if (!hasAccess()) {
      emit()
      return
    }
    val m = context.getSystemService(MediaSessionManager::class.java) ?: return
    try {
      m.addOnActiveSessionsChangedListener(sessionsListener, listenerComponent, handler)
      manager = m
      attach(m.getActiveSessions(listenerComponent))
    } catch (_: SecurityException) {
      // Access was revoked between the check and the call.
      manager = null
      emit()
    }
  }

  private fun stopWatching() {
    try {
      manager?.removeOnActiveSessionsChangedListener(sessionsListener)
    } catch (_: Exception) {
    }
    manager = null
    detachControllers()
    current = null
    latest = null
  }

  private fun detachControllers() {
    for (c in controllers) {
      try {
        c.unregisterCallback(controllerCallback)
      } catch (_: Exception) {
      }
    }
    controllers.clear()
  }

  private fun attach(list: List<MediaController>) {
    detachControllers()
    val own = context.packageName
    for (c in list) {
      if (c.packageName == own) continue
      c.registerCallback(controllerCallback, handler)
      controllers.add(c)
    }
    scheduleEmit()
  }

  /** Coalesces a burst of metadata/state callbacks into one event. */
  private fun scheduleEmit() {
    val h = handler ?: return
    h.removeCallbacks(emitRunnable)
    h.postDelayed(emitRunnable, 120)
  }

  private fun emit() {
    // Prefer a session that is playing; otherwise the system's top-priority one.
    val pick = controllers.firstOrNull { it.playbackState?.state == PlaybackState.STATE_PLAYING }
      ?: controllers.firstOrNull()
    current = pick
    val snapshot = if (watching && hasAccess()) pick?.let(::snapshotOf) else null
    latest = snapshot
    sendEvent("onChange", mapOf("nowPlaying" to snapshot))
  }

  private fun snapshotOf(c: MediaController): Map<String, Any?>? {
    val meta = c.metadata ?: return null
    val title = meta.getString(MediaMetadata.METADATA_KEY_TITLE)
      ?: meta.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
    if (title.isNullOrBlank()) return null
    val artist = meta.getString(MediaMetadata.METADATA_KEY_ARTIST)
      ?: meta.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)
      ?: meta.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE)
    val state = c.playbackState
    val actions = state?.actions ?: 0L
    return mapOf(
      "title" to title,
      "artist" to artist,
      "state" to stateName(state?.state),
      "packageName" to c.packageName,
      "artworkUri" to artworkUri(c.packageName, title, artist, meta),
      "canSkipNext" to (actions and PlaybackState.ACTION_SKIP_TO_NEXT != 0L),
      "canSkipPrevious" to (actions and PlaybackState.ACTION_SKIP_TO_PREVIOUS != 0L),
      // When the player last changed state (a pause sets it), so a paused
      // track still gets its grace after Incline is killed and reopened.
      "stateAgeMs" to state?.lastPositionUpdateTime?.takeIf { it > 0 }?.let { (SystemClock.elapsedRealtime() - it).coerceAtLeast(0).toDouble() },
    )
  }

  private fun stateName(state: Int?): String = when (state) {
    PlaybackState.STATE_PLAYING -> "playing"
    PlaybackState.STATE_PAUSED -> "paused"
    PlaybackState.STATE_BUFFERING,
    PlaybackState.STATE_CONNECTING,
    PlaybackState.STATE_FAST_FORWARDING,
    PlaybackState.STATE_REWINDING,
    PlaybackState.STATE_SKIPPING_TO_NEXT,
    PlaybackState.STATE_SKIPPING_TO_PREVIOUS,
    PlaybackState.STATE_SKIPPING_TO_QUEUE_ITEM -> "buffering"
    PlaybackState.STATE_STOPPED -> "stopped"
    PlaybackState.STATE_ERROR -> "error"
    else -> "none"
  }

  /**
   * Album art as a small JPEG in the cache dir, one file per track. Only the
   * current track's file is kept, so the folder never grows past one image.
   */
  private fun artworkUri(pkg: String, title: String, artist: String?, meta: MediaMetadata): String? {
    val bitmap = meta.getBitmap(MediaMetadata.METADATA_KEY_ART)
      ?: meta.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
      ?: meta.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)
      ?: return null
    val dir = File(context.cacheDir, "media-art").apply { mkdirs() }
    val key = Integer.toHexString("$pkg|$title|$artist|${bitmap.width}x${bitmap.height}".hashCode())
    val file = File(dir, "$key.jpg")
    if (!file.exists()) {
      dir.listFiles()?.forEach { it.delete() }
      try {
        val scaled = scaleDown(bitmap, ART_PX)
        FileOutputStream(file).use { scaled.compress(Bitmap.CompressFormat.JPEG, 85, it) }
        if (scaled !== bitmap) scaled.recycle()
      } catch (_: Exception) {
        file.delete()
        return null
      }
    }
    return file.toURI().toString()
  }

  private fun scaleDown(src: Bitmap, max: Int): Bitmap {
    val longest = maxOf(src.width, src.height)
    if (longest <= max) return src
    val ratio = max.toFloat() / longest
    return Bitmap.createScaledBitmap(src, (src.width * ratio).toInt().coerceAtLeast(1), (src.height * ratio).toInt().coerceAtLeast(1), true)
  }

  private companion object {
    /** 3x a 40 dp thumbnail. */
    const val ART_PX = 120
  }
}
