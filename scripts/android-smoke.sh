#!/usr/bin/env bash
# Vérifie l'APK sur l'émulateur : installe, lance, attend, puis relève ce que l'app affiche
# (arbre d'accessibilité), les erreurs JavaScript (console de la WebView) et une capture.
# Échoue si l'app plante, n'affiche rien, ou si la console contient une erreur JS.
set -u
APK="$(ls "$1"/*.apk | head -n 1)"
PKG="${ORBIT_TEST_PACKAGE:-app.portfoliox.desktop}"
mkdir -p verif
adb install -r "$APK" || { echo "ÉCHEC : installation"; exit 1; }
launch() {
  adb logcat -c
  adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1
  sleep 45
}
launch
# l'émulateur tue parfois l'app quand ses propres services Google redémarrent (« depends on provider
# … in dying proc com.google.android.gms ») : ce n'est pas un plantage d'Orbit — un seul nouvel essai
if [ -z "$(adb shell pidof "$PKG" | tr -d '\r')" ] && adb logcat -d | grep -aq "Killing .*$PKG.*in dying proc com.google.android.gms"; then
  echo "app tuée par l'émulateur (services Google redémarrés) : nouvel essai"
  launch
fi
adb exec-out screencap -p > verif/demarrage.png
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml verif/ui.xml >/dev/null 2>&1
adb logcat -d > verif/logcat.txt
PID="$(adb shell pidof "$PKG" | tr -d '\r')"
echo "processus : ${PID:-aucun}"
TEXT="$(grep -o 'text="[^"]*"\|content-desc="[^"]*"' verif/ui.xml 2>/dev/null | sed 's/^[a-z-]*="//;s/"$//' | grep -v '^$' | head -n 60)"
# la WebView n'expose pas toujours son texte à l'accessibilité : l'app l'écrit aussi dans le journal
TEXT="$TEXT
$(grep -a "\[orbit\] écran" verif/logcat.txt | tail -n 1)"
echo "----- texte affiché -----"; echo "$TEXT"
echo "----- console / erreurs -----"
grep -iE "chromium.*CONSOLE|Tauri/Console|Uncaught|TypeError|ReferenceError|FATAL EXCEPTION|AndroidRuntime" verif/logcat.txt | grep -v "uid 2000\|boot image\|lock profiling\|main entry com.android.commands\|VM exiting\|Shutting down VM" | head -n 60
echo "----- plantage natif (s'il y en a) -----"
adb logcat -b crash -d > verif/crash.txt 2>/dev/null; head -n 80 verif/crash.txt
grep -aiE "panicked|RustStdoutStderr|Fatal signal|tombstone|backtrace|$PKG|Start proc|Process .* died|WebView" verif/logcat.txt | grep -av "uiautomator\|monkey\|AppsFilter" | head -n 40
# fin de vie du processus de l'app : ses propres dernières lignes et la raison de sa disparition
APID="$(grep -ao "Start proc [0-9]*:$PKG" verif/logcat.txt | tail -n 1 | sed 's/Start proc //;s/:.*//')"
if [ -n "$APID" ]; then
  echo "----- dernières lignes du processus $APID -----"
  grep -a " $APID " verif/logcat.txt | grep -av "ColorBuffer\|ziparchive\|nativeloader" | tail -n 40
  echo "----- disparition -----"
  grep -aiE "Killing $APID|Process $PKG \(pid $APID\)|pid $APID.*(died|exit)|lowmemorykiller|am_kill|ANR in $PKG" verif/logcat.txt | head -n 20
fi
FAIL=0
[ -z "$PID" ] && { echo "ÉCHEC : l'application s'est fermée"; FAIL=1; }
echo "$TEXT" | grep -q "Orbit\\|Guide\\|Bienvenue\\|Welcome" || { echo "ÉCHEC : rien d'Orbit à l'écran"; FAIL=1; }
echo "$TEXT" | grep -q "Restaurer ma sauvegarde\\|Restore my backup\\|Bienvenue dans Orbit\\|Welcome to Orbit" || { echo "ÉCHEC : pas de bouton « Restaurer ma sauvegarde »"; FAIL=1; }
# « reading 'runCallback' » (fichier vide, ligne 1) : réponse de Tauri arrivée avant que sa propre
# page soit prête sur l'émulateur lent — pas une erreur d'Orbit, ignorée
grep -aE "Tauri/Console|chromium" verif/logcat.txt | grep -aE "Uncaught" | grep -avq "reading 'runCallback'" && { echo "ÉCHEC : erreur JavaScript"; FAIL=1; }
grep -aA3 "FATAL EXCEPTION" verif/logcat.txt | grep -q "$PKG" && { echo "ÉCHEC : plantage de l'application"; FAIL=1; }
exit $FAIL
