#!/usr/bin/env bash
# Essai de RESTAURATION sur l'émulateur (après android-smoke.sh, Orbit ouvert sur le guide) :
# (l'émulateur est en anglais : Orbit s'y ouvre en anglais, les deux langues sont acceptées)
# une sauvegarde de test est déposée dans Téléchargements, on appuie sur « Restaurer ma
# sauvegarde », on choisit le fichier dans le sélecteur d'Android, puis on attend le bandeau
# « Sauvegarde restaurée ». Captures d'écran de chaque étape dans verif/.
set -u
PKG="${ORBIT_TEST_PACKAGE:-app.portfoliox.desktop}"
NAME=Orbit-test-restauration.json
mkdir -p verif
NOW="$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"
printf '{"format":"orbit-backup","version":1,"savedAt":"%s","txs":[],"wallets":[{"id":"wtest","name":"Wallet restauré","network":"cosmoshub","address":null,"isOwned":true,"createdAt":"%s","lastSync":null,"syncCursor":null}],"assets":[],"denoms":[],"prices":[],"snapshots":[],"settings":{"currency":"EUR","welcome_seen":"1"},"batches":[],"balances":[]}' "$NOW" "$NOW" > "/tmp/$NAME"
adb push "/tmp/$NAME" "/sdcard/Download/$NAME" >/dev/null
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d "file:///sdcard/Download/$NAME" >/dev/null 2>&1
dump() {
  local xml="/sdcard/ui-$RANDOM.xml"
  adb shell uiautomator dump "$xml" >/dev/null 2>&1 && adb pull "$xml" verif/ui-restore.xml >/dev/null 2>&1
}
# centre du nœud dont le texte (ou la description) contient $1 ; vide si absent
find_node() {
  python3 - "$1" <<'PY'
import re, sys, xml.etree.ElementTree as ET
want = sys.argv[1]
try: root = ET.parse("verif/ui-restore.xml").getroot()
except Exception: sys.exit(0)
# pied du guide (fixe en bas) : un bouton passé dessous n'est pas « visible »
foot = None
for n in root.iter("node"):
    if (n.get("content-desc") or n.get("text") or "") in ("Étapes du guide", "Guide steps"):  # émulateur en français ou en anglais
        foot = list(map(int, re.findall(r"\d+", n.get("bounds", ""))))[1]
for n in root.iter("node"):
    if want in (n.get("text") or "") or want in (n.get("content-desc") or ""):
        x1, y1, x2, y2 = map(int, re.findall(r"\d+", n.get("bounds", "")))
        if x2 - x1 < 4 or y2 - y1 < 4: continue  # nœud invisible (surface nulle)
        if foot is not None and want not in ("Étapes du guide", "Guide steps", "C'est parti", "Let's go") and y2 > foot - 2 and y1 < foot + 200: continue  # recouvert par le pied du guide
        print((x1 + x2) // 2, (y1 + y2) // 2); break
PY
}
tap_text() { dump || return 1; local xy; xy="$(find_node "$1")"; [ -n "$xy" ] && { adb shell input tap $xy; echo "appui sur « $1 » ($xy)"; return 0; }; return 1; }
shot() { adb exec-out screencap -p > "verif/restauration-$1.png"; }
# fenêtre système de l'émulateur lent (« System UI isn't responding ») : elle couvre l'écran
dismiss() { for _ in 1 2 3; do tap_text "Wait" || tap_text "Attendre" || return 0; sleep 2; done; }

# ce que voit l'écran (journal de l'essai : les captures ne sont pas toujours lisibles)
describe() {
  dump; echo "----- écran ($1) : $(adb shell wm size | tr -d '\r' | tail -n 1), $(adb shell wm density | tr -d '\r' | tail -n 1) -----"
  python3 - <<'PY'
import xml.etree.ElementTree as ET
try: root = ET.parse("verif/ui-restore.xml").getroot()
except Exception as e: print("pas de vue :", e); raise SystemExit
for n in list(root.iter("node"))[:400]:
    t = (n.get("text") or n.get("content-desc") or "").strip()
    if t: print(f"  {n.get('bounds')} {n.get('class','').split('.')[-1]} « {t[:60]} »")
PY
}
# raison donnée par Android à chaque fermeture d'Orbit, et plantages (application ou système)
why() {
  echo "----- fermetures d'Orbit -----"; adb shell dumpsys activity exit-info "$PKG" | tr -d '\r' | grep -E "timestamp=|reason=|description=|pss=|status=" | head -n 24
  echo "----- plantages -----"; adb logcat -b crash -d | tail -n 70
  echo "----- système -----"; adb logcat -b events,system -d | grep -E "am_(kill|proc_died|crash|anr|low_memory|wtf)|boot_progress_(start|system_run)|Watchdog|lmkd?_kill|killinfo" | tail -n 25
  adb shell cat /proc/meminfo | head -n 3; adb shell dumpsys package com.google.android.webview | grep -m1 versionName; adb shell uptime
}
dismiss
# émulateur lent : il revient parfois à son écran d'accueil alors qu'Orbit tourne toujours → Orbit remis devant (dit
# dans le journal). Orbit vraiment fermé = échec, jamais relancé en silence.
if dump && ! grep -q "package=\"$PKG\"" verif/ui-restore.xml; then
  adb shell pidof "$PKG" >/dev/null || { why; echo "ÉCHEC : Orbit s'est fermé avant l'essai de restauration"; exit 1; }
  echo "Orbit tourne mais n'est plus à l'écran : remis devant"
  adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 8; dismiss
fi
describe guide
shot 0-guide
# 1. bouton de la page (petit écran : on fait défiler la page jusqu'à lui)
OK=""
# fenêtre de bienvenue (consignes, à chaque ouverture tant qu'elle n'est pas cochée) : fermée comme le ferait l'utilisateur
sleep 2
# petit écran : le bouton peut dépasser sous la barre d'Android (l'appui ramenait à l'écran d'accueil) → fin de la fenêtre d'abord
adb shell input swipe 160 520 160 200 400; sleep 1.5
tap_text "C'est parti" || tap_text "Let's go" || tap_text "Let’s go" || true
sleep 1
for _ in 1 2 3 4 5 6; do { tap_text "Restaurer ma sauvegarde" || tap_text "Restore my backup"; } && { OK=1; break; }; adb shell input swipe 160 600 160 265 400; sleep 2.5; done  # la page doit avoir fini de défiler
# même précaution que plus haut : dire si Orbit s'est fermé (échec) ou si l'émulateur est revenu à son accueil (Orbit remis devant, un seul essai de plus)
if [ -z "$OK" ] && dump && ! grep -q "package=\"$PKG\"" verif/ui-restore.xml; then
  adb shell pidof "$PKG" >/dev/null || { why; echo "ÉCHEC : Orbit s'est fermé pendant le guide"; exit 1; }
  echo "Orbit tourne mais n'est plus à l'écran (guide) : remis devant"
  adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 8; dismiss
  for _ in 1 2 3 4 5 6; do { tap_text "Restaurer ma sauvegarde" || tap_text "Restore my backup"; } && { OK=1; break; }; adb shell input swipe 160 520 160 200 400; sleep 2.5; done
fi
[ -z "$OK" ] && { describe "bouton introuvable"; echo "ÉCHEC : bouton « Restaurer ma sauvegarde » introuvable"; exit 1; }
sleep 5; dismiss; describe sélecteur; shot 1-selecteur
# 2. le fichier dans le sélecteur d'Android (récents, sinon Téléchargements)
if ! tap_text "$NAME"; then
  tap_text "Show roots" || tap_text "Afficher les racines" || true; sleep 2
  tap_text "Downloads" || tap_text "Téléchargements" || true; sleep 3
  tap_text "$NAME" || { shot 2-introuvable; echo "ÉCHEC : fichier introuvable dans le sélecteur"; exit 1; }
fi
# 3. restauration puis redémarrage d'Orbit : le bandeau doit apparaître
# La console ne contient plus le texte de la page. Contrôler le bandeau à l'écran.
for i in $(seq 1 12); do
  sleep 4
  if [[ "$i" == 1 ]]; then
    # Le service de progression peut demander les notifications sur Android 13+.
    if dump && grep -q 'permissioncontroller' verif/ui-restore.xml; then
      adb shell input keyevent KEYCODE_BACK
    fi
  fi
  dump || continue
  if grep -qE 'Sauvegarde restaurée|Backup restored' verif/ui-restore.xml && adb shell pidof "$PKG" >/dev/null; then
    shot 3-apres
    echo "RESTAURATION OK"
    exit 0
  fi
done
shot 3-apres
# ce que montre l'écran à la fin : l'échec doit s'expliquer sans la capture
describe "après restauration"
echo "Orbit ouvert : $(adb shell pidof "$PKG" || echo non) ; au premier plan : $(adb shell dumpsys activity activities | grep -m1 -iE 'topResumedActivity|mResumedActivity' | tr -d '\r')"
why
echo "ÉCHEC : confirmation de restauration absente"
exit 1
