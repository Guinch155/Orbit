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
import androidx.core.content.ContextCompat

/**
 * Service de premier plan « synchronisation de données » (synchro, sauvegarde, restauration) : tant qu'il tourne, Android ne gèle
 * pas Orbit en arrière-plan (réseau et calculs continuent). Notification discrète, sans son,
 * qui ouvre Orbit. Arrêté par Orbit en fin de synchro ; garde-fou : verrou de veille de 30 min.
 */
class KeepAliveService : Service() {
  companion object {
    const val EXTRA_LANG = "lang"
    const val EXTRA_TITLE = "title"
    const val EXTRA_TEXT = "text"
    const val EXTRA_DONE = "done"
    const val EXTRA_TOTAL = "total"
    private const val CHANNEL = "orbit_sync"
    private const val ID = 4711

    @Volatile
    var running = false
      private set

    /**
     * Android ferme Orbit si un service demandé est arrêté avant d'avoir affiché sa notification (« did not then call
     * startForeground »). Tâche très courte : la fin arrivait parfois avant ce démarrage. Un arrêt demandé pendant
     * qu'un démarrage est en route attend donc que celui-ci soit fini.
     */
    private val lock = Any()
    private var starting = 0
    private var stopWanted = false

    fun launch(context: Context, intent: Intent) {
      synchronized(lock) { starting++; stopWanted = false }
      try { ContextCompat.startForegroundService(context, intent) }
      catch (e: Exception) { synchronized(lock) { starting-- }; throw e }
    }

    fun halt(context: Context) {
      synchronized(lock) {
        running = false // une tâche lancée juste après redémarre le service, au lieu d'écrire sur celui qui s'arrête
        if (starting > 0) { stopWanted = true; return }
      }
      context.stopService(Intent(context, KeepAliveService::class.java))
    }

    /** Le réglage Orbit prime sur la langue du système. */
    fun language(context: Context, requested: String?): String =
      if (requested == "fr" || requested == "en") requested
      else if (context.resources.configuration.locales[0].language == "fr") "fr" else "en"

    /** Change le libellé, sans supprimer un canal ni ses réglages utilisateur. */
    private fun channel(nm: NotificationManager, id: String, name: String, importance: Int, silent: Boolean = false) {
      if (Build.VERSION.SDK_INT < 26) return
      val old = nm.getNotificationChannel(id)
      if (old != null) {
        if (old.name.toString() != name) {
          old.name = name
          nm.createNotificationChannel(old)
        }
      } else {
        nm.createNotificationChannel(NotificationChannel(id, name, importance).apply {
          if (silent) setSound(null, null)
        })
      }
    }

    /** Nouveau texte et progression de la notification (service déjà lancé : pas de redémarrage). */
    fun update(context: Context, title: String, text: String, done: Int, total: Int, lang: String) {
      context.getSystemService(NotificationManager::class.java).notify(ID, notification(context, title, text, done, total, lang))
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
    fun done(context: Context, title: String, text: String, ok: Boolean, lang: String) {
      val nm = context.getSystemService(NotificationManager::class.java)
      channel(nm, CHANNEL_DONE, if (lang == "en") "Backup and restore results" else "Résultats de sauvegarde et restauration", NotificationManager.IMPORTANCE_DEFAULT, true)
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
    private fun notification(context: Context, title: String, text: String, done: Int, total: Int, lang: String): Notification {
      val nm = context.getSystemService(NotificationManager::class.java)
      channel(nm, CHANNEL, if (lang == "en") "Sync and backup" else "Synchronisation et sauvegarde", NotificationManager.IMPORTANCE_LOW)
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
    val lang = language(this, intent?.getStringExtra(EXTRA_LANG))
    val title = intent?.getStringExtra(EXTRA_TITLE) ?: if (lang == "en") "Orbit is syncing" else "Orbit synchronise"
    val text = intent?.getStringExtra(EXTRA_TEXT) ?: if (lang == "en") "Synchronizing…" else "Synchronisation en cours…"
    val n = notification(this, title, text, intent?.getIntExtra(EXTRA_DONE, 0) ?: 0, intent?.getIntExtra(EXTRA_TOTAL, 0) ?: 0, lang)
    if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    else startForeground(ID, n)
    val stopNow = synchronized(lock) {
      if (starting > 0) starting--
      running = !stopWanted
      stopWanted && starting == 0
    }
    // `startId` : ne s'arrête pas si une autre tâche vient d'être lancée
    if (stopNow) { stopSelf(startId); return START_NOT_STICKY }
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
