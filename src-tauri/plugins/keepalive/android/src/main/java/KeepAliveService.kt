package app.orbit.keepalive

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat

/**
 * Service de premier plan « synchronisation de données » (synchro, sauvegarde, restauration) : tant qu'il tourne, Android ne gèle
 * pas Orbit en arrière-plan (réseau et calculs continuent). Notification discrète, sans son,
 * qui ouvre Orbit. Arrêté par Orbit en fin de synchro ; garde-fou : verrou de veille de 30 min.
 */
class KeepAliveService : Service() {
  companion object {
    const val EXTRA_TITLE = "title"
    const val EXTRA_TEXT = "text"
    const val EXTRA_DONE = "done"
    const val EXTRA_TOTAL = "total"
    private const val CHANNEL = "orbit_sync"
    private const val ID = 4711

    @Volatile
    var running = false
      private set

    /** Nouveau texte et progression de la notification (service déjà lancé : pas de redémarrage). */
    fun update(context: Context, title: String, text: String, done: Int, total: Int) {
      context.getSystemService(NotificationManager::class.java).notify(ID, notification(context, title, text, done, total))
    }

    private const val CHANNEL_DONE = "orbit_done"
    private const val ID_DONE = 4712

    private fun openOrbit(context: Context): PendingIntent? =
      context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
        PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      }

    /**
     * Notification de fin (sauvegarde, restauration) : reste dans la barre de notifications jusqu'à ce
     * qu'on la touche (ouvre Orbit) ou qu'on la balaie. Sans son.
     */
    fun done(context: Context, title: String, text: String, ok: Boolean) {
      val nm = context.getSystemService(NotificationManager::class.java)
      if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL_DONE) == null) {
        nm.createNotificationChannel(NotificationChannel(CHANNEL_DONE, "Sauvegarde terminée", NotificationManager.IMPORTANCE_DEFAULT).apply { setSound(null, null) })
      }
      val n = NotificationCompat.Builder(context, CHANNEL_DONE)
        .setContentTitle(title)
        .setContentText(text)
        .setStyle(NotificationCompat.BigTextStyle().bigText(text))
        .setSmallIcon(if (ok) context.applicationInfo.icon else android.R.drawable.stat_notify_error)
        .setAutoCancel(true)
        .setSilent(true)
        .setContentIntent(openOrbit(context))
        .build()
      nm.notify(ID_DONE, n)
    }

    /** total = 0 : barre animée (étape finale, durée inconnue). */
    private fun notification(context: Context, title: String, text: String, done: Int, total: Int): Notification {
      val nm = context.getSystemService(NotificationManager::class.java)
      if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Synchronisation et sauvegarde", NotificationManager.IMPORTANCE_LOW))
      }
      val open = openOrbit(context)
      return NotificationCompat.Builder(context, CHANNEL)
        .setContentTitle(title)
        .setContentText(text)
        .setSmallIcon(context.applicationInfo.icon)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setSilent(true)
        .setContentIntent(open)
        .setProgress(total, done.coerceIn(0, maxOf(total, 0)), total <= 0)
        .build()
    }
  }

  private var wake: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val n = notification(this, intent?.getStringExtra(EXTRA_TITLE) ?: "Orbit synchronise", intent?.getStringExtra(EXTRA_TEXT) ?: "Synchronisation en cours…", intent?.getIntExtra(EXTRA_DONE, 0) ?: 0, intent?.getIntExtra(EXTRA_TOTAL, 0) ?: 0)
    if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    else startForeground(ID, n)
    running = true
    if (wake == null) {
      wake = getSystemService(PowerManager::class.java)
        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "orbit:sync")
        .apply { acquire(30 * 60 * 1000L) }
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    running = false
    wake?.let { if (it.isHeld) it.release() }
    wake = null
    super.onDestroy()
  }
}
