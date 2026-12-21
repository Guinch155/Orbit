#!/usr/bin/env bash
# L'essai éphémère ne publie ni captures ni journaux de l'émulateur.
set -eu
if [[ "${ORBIT_TEST_PACKAGE:-}" == app.portfoliox.desktop.essai ]]; then
  adb shell wm size 1080x2280
  adb shell wm density 360
fi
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
