#!/usr/bin/env bash
# L'essai éphémère ne publie ni captures ni journaux de l'émulateur.
set -eu
if [[ "${ORBIT_TEST_PACKAGE:-}" == app.portfoliox.desktop.essai ]]; then
  adb shell wm size 1080x2280
  adb shell wm density 360
fi
# Téléphone virtuel tout neuf : ses services Google redémarrent une à deux fois et Android ferme alors toute app qui en
# dépend (« depends on provider … »). On attend qu'ils n'aient pas bougé depuis 40 s (3 min 30 au plus).
last="" same=0
for _ in $(seq 1 21); do
  now="$(adb shell pidof com.google.android.gms.persistent com.google.android.gms 2>/dev/null | tr -d '\r' || true)"
  if [[ -n "$now" && "$now" == "$last" ]]; then same=$((same + 1)); else same=0; fi
  last="$now"
  [[ "$same" -ge 4 ]] && break
  sleep 10
done
echo "services Google du téléphone virtuel : $([[ "$same" -ge 4 ]] && echo stables || echo "encore en mouvement")"
for phase in smoke restore; do
  if [[ "${ORBIT_TEST_PACKAGE:-}" == app.portfoliox.desktop.essai ]]; then
    log="$RUNNER_TEMP/$phase.txt"
    if ! bash "scripts/android-$phase.sh" livraison > "$log" 2>&1; then
      grep '^ÉCHEC' "$log" || echo "Échec de la phase $phase"
      grep -E '^appui sur|^pas de vue' "$log" | tail -10 || true
      # Aucun texte de portefeuille dans les journaux.
      for ui in verif/ui.xml verif/ui-restore.xml; do
        if [[ -s "$ui" ]]; then
          grep -oE 'android.widget.[A-Za-z]+|android.webkit.WebView|package="[a-z.]+[a-z]"|Bienvenue|Welcome|Restore my backup|Restaurer ma sauvegarde|Download|Orbit|Sauvegarde restaurée|Backup restored|Allow|Cancel|OK|Close app' "$ui" | sort | uniq -c || true
        fi
      done
      exit 1
    fi
    echo "Essai Android validé ($phase)"
  else
    bash "scripts/android-$phase.sh" livraison
  fi
done
