#!/usr/bin/env bash
# APK d'essai avec sa propre identité et la clé de débogage éphémère du runner.
set -euo pipefail
test "$(node -p "require('./src-tauri/tauri.conf.json').identifier")" = app.portfoliox.desktop.essai
sdkmanager --install "ndk;27.0.12077973"
export NDK_HOME="$ANDROID_HOME/ndk/27.0.12077973"

# Miroir public de Maven Central en amont des dépôts par défaut de Gradle.
export GRADLE_USER_HOME="$RUNNER_TEMP/gradle-orbit-essai"
mkdir -p "$GRADLE_USER_HOME/init.d"
cat > "$GRADLE_USER_HOME/init.d/orbit.gradle" <<'GRADLE'
def mirror = "https://maven-central.storage-download.googleapis.com/maven2/"
beforeSettings { settings ->
    settings.pluginManagement.repositories {
        maven { url = uri(mirror) }
        google()
        gradlePluginPortal()
        mavenCentral()
    }
}
allprojects {
    buildscript.repositories { maven { url = uri(mirror) } }
    repositories { maven { url = uri(mirror) } }
}
GRADLE

npx --no-install tauri android init --ci
cp -r src-tauri/icons "$RUNNER_TEMP/icons-pc"
npx --no-install tauri icon src-tauri/icons/icon.png
cp -r "$RUNNER_TEMP/icons-pc/." src-tauri/icons/

# Même correction wry que dans le build officiel pour les réponses tardives.
cargo fetch --manifest-path src-tauri/Cargo.toml
V=$(grep -A1 '^name = "wry"$' src-tauri/Cargo.lock | sed -n 's/^version = "\(.*\)"$/\1/p' | head -1)
SRC=$(ls -d ~/.cargo/registry/src/*/wry-$V | head -1)
PATCH="$RUNNER_TEMP/wry-essai"
cp -r "$SRC" "$PATCH"
perl -0777 -pi -e 's/(tx\.send(\((?:[^()]++|(?2))*\)))\s*\.unwrap\(\)/$1.unwrap_or(())/g' "$PATCH/src/android/main_pipe.rs"
test "$(grep -c 'unwrap_or(())' "$PATCH/src/android/main_pipe.rs")" -ge 4
mkdir -p .cargo
printf '[patch.crates-io]\nwry = { path = "%s" }\n' "$PATCH" >> .cargo/config.toml

for attempt in 1 2 3; do
  if npx --no-install tauri android build --apk --debug --target aarch64 --target x86_64 2>&1 | tee "$RUNNER_TEMP/android.log"; then
    break
  fi
  if (( attempt == 3 )) || ! grep -qiE '429|Too Many Requests|timed out|502 Bad Gateway|503 Service' "$RUNNER_TEMP/android.log"; then
    exit 1
  fi
  sleep "$((45 * attempt))"
done
APK=$(find src-tauri/gen/android/app/build/outputs/apk -name '*.apk' -print -quit)
test -s "$APK"
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -n 1)
"$BT/apksigner" verify "$APK"
"$BT/aapt" dump badging "$APK" > "$RUNNER_TEMP/manifest.txt"
grep -qF "package: name='app.portfoliox.desktop.essai'" "$RUNNER_TEMP/manifest.txt"
grep -q 'arm64-v8a' "$RUNNER_TEMP/manifest.txt"
cp "$APK" "livraison/Orbit-Essai_$(node -p "require('./package.json').version")_android.apk"
