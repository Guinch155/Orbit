#!/usr/bin/env bash
# L'essai éphémère ne publie ni captures ni journaux de l'émulateur.
set -eu
for phase in smoke restore; do
  if [[ "${ORBIT_TEST_PACKAGE:-}" == app.portfoliox.desktop.essai ]]; then
    log="$RUNNER_TEMP/$phase.txt"
    if ! bash "scripts/android-$phase.sh" livraison > "$log" 2>&1; then
      grep '^ÉCHEC' "$log" || echo "Échec de la phase $phase"
      exit 1
    fi
    echo "Essai Android validé ($phase)"
  else
    bash "scripts/android-$phase.sh" livraison
  fi
done
