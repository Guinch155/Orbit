package app.orbit.keepalive

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/** Fournisseur dédié : ne partage que le dossier « mise-a-jour » du cache d'Orbit. */
class UpdateFileProvider : FileProvider()

/**
 * Mise à jour d'Orbit : téléchargée du dépôt GitHub d'Orbit, contrôlée (SHA-256), puis confiée à
 * l'installateur d'Android, qui demande l'accord et vérifie la signature.
 */
object OrbitUpdate {
  private const val PREFIX = "https://github.com/Guinch155/Orbit/releases/download/"
  @Volatile var done = 0L
  @Volatile var total = 0L
  @Volatile private var busy = false

  /** false : l'écran « Installer des applis inconnues » vient d'être ouvert. */
  fun allowed(activity: Activity): Boolean {
    if (Build.VERSION.SDK_INT < 26 || activity.packageManager.canRequestPackageInstalls()) return true
    activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.packageName)))
    return false
  }

  /** À appeler hors du fil principal. */
  fun download(activity: Activity, url: String, sha256: String, size: Long): File {
    if (!url.startsWith(PREFIX) || !Regex("[0-9a-f]{64}").matches(sha256)) throw Exception("adresse de mise à jour refusée")
    synchronized(this) { if (busy) throw Exception("téléchargement déjà en cours"); busy = true }
    try {
      val dir = File(activity.cacheDir, "mise-a-jour").apply { mkdirs() }
      val apk = File(dir, "Orbit.apk")
      if (apk.exists() && hash(apk) == sha256) return apk
      done = 0L; total = size
      val part = File(dir, "Orbit.part")
      val c = URL(url).openConnection() as HttpURLConnection
      c.connectTimeout = 20_000; c.readTimeout = 30_000
      c.setRequestProperty("User-Agent", "Orbit-update-check")
      try {
        if (c.responseCode != 200) throw Exception("HTTP " + c.responseCode)
        if (c.url.protocol != "https") throw Exception("connexion non sécurisée")
        if (total <= 0) total = c.contentLength.toLong()
        c.inputStream.use { input -> part.outputStream().use { out ->
          val buf = ByteArray(1 shl 16)
          while (true) { val n = input.read(buf); if (n < 0) break; out.write(buf, 0, n); done += n }
        } }
      } finally { c.disconnect() }
      if (hash(part) != sha256) { part.delete(); throw Exception("Fichier incomplet ou modifié : il n'a pas été ouvert. Réessaie.") }
      apk.delete()
      if (!part.renameTo(apk)) throw Exception("espace insuffisant ou fichier bloqué")
      return apk
    } finally { busy = false }
  }

  fun open(activity: Activity, apk: File) {
    val uri = FileProvider.getUriForFile(activity, activity.packageName + ".orbitupdate", apk)
    activity.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
      .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
  }

  private fun hash(f: File): String {
    val md = MessageDigest.getInstance("SHA-256")
    f.inputStream().use { i -> val b = ByteArray(1 shl 16); while (true) { val n = i.read(b); if (n < 0) break; md.update(b, 0, n) } }
    return md.digest().joinToString("") { "%02x".format(it) }
  }
}
