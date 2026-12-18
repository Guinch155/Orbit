package app.orbit.keepalive

import android.Manifest
import android.app.Activity
import android.app.Application
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import app.tauri.plugin.JSObject
import java.io.File
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.webkit.WebView
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

@InvokeArg
class CopyArgs {
  var src: String = ""
  var uri: String = ""
}

@InvokeArg
class StartArgs {
  var title: String? = null
  var text: String? = null
  var done: Int = 0
  var total: Int = 0
}

/**
 * Synchro, sauvegarde et restauration en arrière-plan : le service de premier plan garde le processus, et la page (WebView,
 * où tourne la synchro) est gardée active tant qu'elle dure — sinon Android met la page en pause
 * dès qu'Orbit passe en arrière-plan et la synchro s'arrête.
 */
@TauriPlugin
class KeepAlivePlugin(private val activity: Activity) : Plugin(activity) {
  private var askedNotif = false
  private var webView: WebView? = null
  private val main = Handler(Looper.getMainLooper())
  private var inBackground = false

  init {
    activity.application.registerActivityLifecycleCallbacks(object : Application.ActivityLifecycleCallbacks {
      // après la mise en pause par l'appli elle-même : on relance la page si une synchro tourne
      // (léger délai : passe après la mise en pause / le masquage faits par Android et l'appli)
      override fun onActivityPaused(a: Activity) { if (a === activity) main.postDelayed({ keepPageAwake() }, 300) }
      override fun onActivityStopped(a: Activity) { if (a === activity) { inBackground = true; main.postDelayed({ keepPageAwake() }, 300) } }
      override fun onActivityCreated(a: Activity, b: Bundle?) {}
      override fun onActivityStarted(a: Activity) { if (a === activity) inBackground = false }
      override fun onActivityResumed(a: Activity) {}
      override fun onActivitySaveInstanceState(a: Activity, b: Bundle) {}
      override fun onActivityDestroyed(a: Activity) {}
    })
  }

  override fun load(webView: WebView) {
    this.webView = webView
  }

  /**
   * Page cachée : Android la met en pause puis la gèle (« plus visible »). Pendant une synchro, on
   * la relance et on la déclare visible pour qu'elle continue ; rendue à la normale à la fin.
   */
  private fun keepPageAwake() {
    if (!KeepAliveService.running) return
    webView?.let {
      it.onResume()
      it.resumeTimers()
      if (inBackground) it.dispatchWindowVisibilityChanged(View.VISIBLE)
    }
  }

  private fun releasePage() {
    main.post {
      // synchro finie alors qu'Orbit est caché : la page redevient « cachée » (économie de batterie)
      if (inBackground) webView?.dispatchWindowVisibilityChanged(View.GONE)
    }
  }

  /** Page aussi prioritaire quand elle n'est pas visible (Android 8+), le temps de la synchro. */
  private fun pagePriority(syncing: Boolean) {
    if (Build.VERSION.SDK_INT < 26) return
    main.post { webView?.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, !syncing) }
  }

  @Command
  fun start(invoke: Invoke) {
    try {
      val args = invoke.parseArgs(StartArgs::class.java)
      // Android 13+ : sans cette autorisation le service tourne quand même, la notification est juste cachée
      if (Build.VERSION.SDK_INT >= 33 && !askedNotif &&
        ContextCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
        askedNotif = true
        ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 4711)
      }
      val text = args.text ?: "Synchronisation en cours…"
      // déjà lancé : seule la notification change (Android interdit de relancer un service depuis l'arrière-plan)
      val title = args.title ?: "Orbit synchronise"
      if (KeepAliveService.running) KeepAliveService.update(activity, title, text, args.done, args.total)
      else {
        pagePriority(true)
        ContextCompat.startForegroundService(activity, Intent(activity, KeepAliveService::class.java)
          .putExtra(KeepAliveService.EXTRA_TITLE, title)
          .putExtra(KeepAliveService.EXTRA_TEXT, text)
          .putExtra(KeepAliveService.EXTRA_DONE, args.done)
          .putExtra(KeepAliveService.EXTRA_TOTAL, args.total))
      }
      invoke.resolve()
    } catch (e: Exception) {
      invoke.reject(e.message ?: "service indisponible")
    }
  }

  /**
   * Copie un fichier local (préparé par Orbit dans son cache) vers l'emplacement choisi dans le
   * sélecteur du téléphone (Google Drive…), par un flux Android natif. L'écriture morceau par
   * morceau depuis la page laissait des fichiers VIDES (0 Ko) sur Google Drive. Renvoie les octets
   * écrits et la taille annoncée par le fournisseur (-1 s'il ne la donne pas). Fichier local effacé.
   */
  @Command
  fun copyToUri(invoke: Invoke) {
    val args = invoke.parseArgs(CopyArgs::class.java)
    Thread {
      val src = File(args.src)
      try {
        val uri = Uri.parse(args.uri)
        val cr = activity.contentResolver
        var written = 0L
        // « w » : le seul mode que tous les fournisseurs acceptent (Google Drive refuse « rw »)
        src.inputStream().use { input ->
          (cr.openOutputStream(uri, "w") ?: throw Exception("emplacement impossible à ouvrir")).use { out ->
            written = input.copyTo(out, 1 shl 20)
            out.flush()
          }
        }
        var size = -1L
        try {
          cr.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst() && !c.isNull(0)) size = c.getLong(0)
          }
        } catch (_: Exception) { /* taille inconnue : rien à conclure */ }
        // Google Drive (et d'autres fournisseurs) annonce 0 octet tant que son envoi n'est pas
        // terminé : on relit alors le fichier écrit pour vérifier son contenu réel
        var readBack = -1L
        if (size in 0L until written) {
          try {
            cr.openInputStream(uri)?.use { inp ->
              val buf = ByteArray(1 shl 20)
              var n = 0L
              while (true) { val r = inp.read(buf); if (r < 0) break; n += r }
              readBack = n
            }
          } catch (_: Exception) { /* relecture impossible : rien à conclure */ }
        }
        val ret = JSObject()
        ret.put("written", written)
        ret.put("size", size)
        ret.put("readBack", readBack)
        invoke.resolve(ret)
      } catch (e: Exception) {
        invoke.reject(e.message ?: e.toString())
      } finally {
        src.delete()
      }
    }.start()
  }

  @Command
  fun stop(invoke: Invoke) {
    activity.stopService(Intent(activity, KeepAliveService::class.java))
    pagePriority(false)
    releasePage()
    invoke.resolve()
  }
}
