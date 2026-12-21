#!/usr/bin/env bash
# Préversion GitHub des fichiers vérifiés, sans reconstruire ni déplacer un tag.
set -euo pipefail
[[ "$GITHUB_REPOSITORY" == Guinch155/Orbit && "$GITHUB_REF" == refs/heads/codex/orbit-fiabilite ]]
[[ "$1" =~ ^essai-([1-9][0-9]*)$ ]]
id=${BASH_REMATCH[1]}
api="repos/$GITHUB_REPOSITORY"
run=$(gh api "$api/actions/runs/$id")
jq -e --arg repo "$GITHUB_REPOSITORY" '
  .head_repository.full_name == $repo and .head_branch == "codex/orbit-fiabilite" and
  .path == ".github/workflows/build-essai.yml" and .event == "push" and
  .status == "completed" and .conclusion == "success"
' <<< "$run" >/dev/null
sha=$(jq -r .head_sha <<< "$run")
number=$(jq -r .run_number <<< "$run")
[[ "$sha" =~ ^[0-9a-f]{40}$ && "$number" =~ ^[1-9][0-9]*$ ]]
git merge-base --is-ancestor "$sha" HEAD
version=$(git show "$sha:package.json" | jq -r .version)
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
tag="v$version-codex.$number"
# L'étiquette légère est posée sur le commit compilé, jamais sur main.
test "$(gh api "$api/git/ref/tags/$tag" --jq .object.sha)" = "$sha"
out=$(mktemp -d)
for os in Android Windows Linux macOS; do
  gh run download "$id" -R "$GITHUB_REPOSITORY" -n "Orbit-Essai-$os-$number" -D "$out/$os"
  (cd "$out/$os" && sha256sum --strict -c SHA256.txt)
  grep -qF "## V$version " "$out/$os/NOTES-DE-VERSION.md"
  diff -q --strip-trailing-cr "$out/Android/LICENSE.md" "$out/$os/LICENSE.md"
done
git show "$sha:CHANGELOG.md" > "$out/changelog"
cd "$out"
mkdir fichiers
copier() {
  test "$#" = 2 && test -s "$1" || { echo "Installateur absent ou ambigu"; exit 1; }
  cp "$1" "fichiers/$2"
}
nom="Orbit-Essai_$version"
copier Android/*.apk "${nom}_android.apk"
copier Windows/*.exe "${nom}_x64-setup.exe"
copier Windows/*.msi "${nom}_x64_fr-FR.msi"
copier Linux/*.AppImage "${nom}_amd64.AppImage"
copier Linux/*.deb "${nom}_amd64.deb"
copier macOS/*.dmg "${nom}_universal.dmg"
copier Windows/Orbit-Essai-Demo.html Orbit-Essai-Demo.html
cp Android/LICENSE.md fichiers/
awk -v v="## V$version " 'index($0, v) == 1 { on = 1; next } on && /^## V/ { exit } on' changelog > changements.md
grep -q '^- ' changements.md
url="https://github.com/$GITHUB_REPOSITORY/releases/download/$tag"
cat > publication.md <<NOTES
**Préversion de la branche [codex/orbit-fiabilite](https://github.com/$GITHUB_REPOSITORY/tree/$sha).** Orbit Essai s’installe séparément. Garde Orbit et utilise des données fictives. Pour l’application habituelle, consulte la [version stable](https://github.com/$GITHUB_REPOSITORY/releases/latest).

### Téléchargements

1. **Android** · [APK pour Android 64 bits]($url/${nom}_android.apk)
2. **Windows** · [Installateur EXE]($url/${nom}_x64-setup.exe) ou [MSI]($url/${nom}_x64_fr-FR.msi)
3. **Linux** · [AppImage]($url/${nom}_amd64.AppImage) ou [Debian et Ubuntu]($url/${nom}_amd64.deb)
4. **macOS** · [DMG universel Intel et Apple Silicon]($url/${nom}_universal.dmg)

[Démo HTML à télécharger]($url/Orbit-Essai-Demo.html) · [Empreintes SHA-256]($url/SHA256.txt)

L’APK de débogage possède une signature temporaire. Une future préversion pourra nécessiter de désinstaller uniquement Orbit Essai. La préversion Mac n’est pas notariée par Apple.
NOTES
cat changements.md >> publication.md
cp publication.md fichiers/NOTES-DE-VERSION.md
(cd fichiers && sha256sum ./* > SHA256.txt)
gh release create "$tag" -R "$GITHUB_REPOSITORY" --verify-tag --target "$sha" --prerelease --latest=false \
  --title "Orbit Essai v$version · Codex #$number" --notes-file publication.md fichiers/*
