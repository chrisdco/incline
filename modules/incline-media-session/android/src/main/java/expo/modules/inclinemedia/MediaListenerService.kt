package expo.modules.inclinemedia

import android.service.notification.NotificationListenerService

/**
 * Empty on purpose. Android lists other apps' media sessions only to an
 * enabled notification listener, so this service exists to be granted.
 * It reads no notifications (the callbacks stay as the no-op defaults).
 */
class MediaListenerService : NotificationListenerService()
