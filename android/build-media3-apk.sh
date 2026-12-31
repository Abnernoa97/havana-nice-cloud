#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

GRADLE_VERSION="8.11.1"
CMDLINE_TOOLS_VERSION="15859902"
# Gradle is the sole source of APK version identity.
VERSION_NAME="$(sed -nE "s/^[[:space:]]*versionName '([0-9]+\.[0-9]+\.[0-9]+)'[[:space:]]*$/\1/p" app/build.gradle)"
VERSION_CODE="$(sed -nE 's/^[[:space:]]*versionCode ([0-9]+)[[:space:]]*$/\1/p' app/build.gradle)"
[[ "$VERSION_NAME" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$VERSION_CODE" =~ ^[1-9][0-9]*$ ]] || {
  echo "ERROR: Gradle version identity missing or ambiguous." >&2
  exit 2
}
VARIANT="${HNC_APK_VARIANT:-debug}"
case "$VARIANT" in
  debug) TASKS=(:app:testDebugUnitTest :app:assembleDebug) ;;
  release)
    [[ -n "${HNC_SIGNING_KEYSTORE:-}" && -f "$HNC_SIGNING_KEYSTORE" ]] || { echo "Original key required for candidate" >&2; exit 2; }
    VERSION_NAME="$(jq -er .version ../releases/android-hardening-candidate.json)"
    VERSION_CODE="$(jq -er .versionCode ../releases/android-hardening-candidate.json)"
    TASKS=(-PhncHardeningCandidate :app:testReleaseUnitTest :app:assembleRelease) ;;
  *) echo "Unknown APK variant" >&2; exit 2 ;;
esac
OUT_NAME="HAVANA-NICE-CLOUD-Media3-v${VERSION_NAME}-debug.apk"
if [[ "$VARIANT" == release ]]; then
  OUT_NAME="HAVANA-NICE-CLOUD-Media3-v${VERSION_NAME}-release.apk"
fi
LOCAL_SDK="$ROOT_DIR/.android-sdk"

if [[ -z "${ANDROID_SDK_ROOT:-}" && -n "${ANDROID_HOME:-}" ]]; then
  export ANDROID_SDK_ROOT="$ANDROID_HOME"
fi

if [[ -z "${ANDROID_SDK_ROOT:-}" ]]; then
  export ANDROID_SDK_ROOT="$LOCAL_SDK"
fi
export ANDROID_HOME="$ANDROID_SDK_ROOT"

mkdir -p "$ANDROID_SDK_ROOT"

if ! command -v java >/dev/null 2>&1; then
  echo "ERROR: Java no está instalado. Se requiere JDK 17 o superior."
  exit 2
fi

JAVA_MAJOR="$(java -version 2>&1 | awk -F[\".] '/version/ {print ($2=="1"?$3:$2)}' | head -1)"
if [[ -n "$JAVA_MAJOR" && "$JAVA_MAJOR" -lt 17 ]]; then
  echo "ERROR: Se requiere JDK 17 o superior. Detectado: $JAVA_MAJOR"
  exit 2
fi

ensure_tools() {
  if [[ -x "$ANDROID_SDK_ROOT/cmdline-tools/latest/bin/sdkmanager" ]]; then
    return
  fi

  if ! command -v curl >/dev/null 2>&1 || ! command -v unzip >/dev/null 2>&1; then
    echo "ERROR: Se necesitan curl y unzip para preparar Android SDK."
    exit 2
  fi

  TMP="$ROOT_DIR/.android-sdk-tools"
  ZIP="$TMP/cmdline-tools.zip"
  rm -rf "$TMP"
  mkdir -p "$TMP" "$ANDROID_SDK_ROOT/cmdline-tools"

  echo "Descargando Android Command Line Tools oficiales..."
  curl -fL --retry 3     "https://dl.google.com/android/repository/commandlinetools-linux-${CMDLINE_TOOLS_VERSION}_latest.zip"     -o "$ZIP"

  unzip -q -o "$ZIP" -d "$TMP/unpacked"
  rm -rf "$ANDROID_SDK_ROOT/cmdline-tools/latest"
  mkdir -p "$ANDROID_SDK_ROOT/cmdline-tools/latest"
  cp -R "$TMP/unpacked/cmdline-tools/." "$ANDROID_SDK_ROOT/cmdline-tools/latest/"
  rm -rf "$TMP"
}

ensure_sdk_packages() {
  SDKMANAGER="$ANDROID_SDK_ROOT/cmdline-tools/latest/bin/sdkmanager"

  yes | "$SDKMANAGER" --sdk_root="$ANDROID_SDK_ROOT" --licenses >/dev/null || true

  "$SDKMANAGER" --sdk_root="$ANDROID_SDK_ROOT"     "platform-tools"     "platforms;android-36"     "build-tools;35.0.0"
}

run_gradle() {
  if [[ -x "./gradlew" ]]; then
    ./gradlew "$@"
    return
  fi

  if command -v gradle >/dev/null 2>&1; then
    gradle "$@"
    return
  fi

  LOCAL_GRADLE="$ROOT_DIR/.local-gradle/gradle-$GRADLE_VERSION/bin/gradle"
  if [[ ! -x "$LOCAL_GRADLE" ]]; then
    mkdir -p "$ROOT_DIR/.local-gradle"
    ZIP="$ROOT_DIR/.local-gradle/gradle-$GRADLE_VERSION-bin.zip"

    if ! command -v curl >/dev/null 2>&1 || ! command -v unzip >/dev/null 2>&1; then
      echo "ERROR: Falta Gradle y también curl/unzip para descargarlo automáticamente."
      exit 2
    fi

    echo "Descargando Gradle $GRADLE_VERSION..."
    curl -fL --retry 3       "https://services.gradle.org/distributions/gradle-$GRADLE_VERSION-bin.zip"       -o "$ZIP"
    unzip -q -o "$ZIP" -d "$ROOT_DIR/.local-gradle"
  fi

  "$LOCAL_GRADLE" "$@"
}

if [[ "$VARIANT" == release || "${HNC_BUNDLE_CLOUD_SHELL:-0}" == 1 ]]; then
  # Build the exact existing UI from the locked source at APK build time.
  (cd "$ROOT_DIR/.." && npm ci && npm run build && node scripts/stage-android-cloud-shell.mjs)
fi

ensure_tools
ensure_sdk_packages

# Persist the SDK path so Gradle can always find it, even in a fresh terminal.
SDK_ESCAPED="${ANDROID_SDK_ROOT//\\/\\\\}"
printf 'sdk.dir=%s\n' "$SDK_ESCAPED" > "$ROOT_DIR/local.properties"

echo
echo "Compilando HAVANA NICE CLOUD Android + Media3..."
set +e
run_gradle --no-daemon --stacktrace "${TASKS[@]}" 2>&1 | tee "$ROOT_DIR/media3-build.log"
BUILD_STATUS=${PIPESTATUS[0]}
set -e

if [[ "$BUILD_STATUS" -ne 0 ]]; then
  echo
  echo "BUILD FAILED. Resumen del error:"
  grep -E "e: |error:|Unresolved reference|FAILURE:|What went wrong|Execution failed" "$ROOT_DIR/media3-build.log" | tail -n 80 || true
  exit "$BUILD_STATUS"
fi

APK="$ROOT_DIR/app/build/outputs/apk/debug/app-debug.apk"
if [[ "$VARIANT" == release ]]; then
  APK="$ROOT_DIR/app/build/outputs/apk/release/app-release.apk"
fi
if [[ ! -f "$APK" ]]; then
  echo "ERROR: Gradle terminó pero no apareció el APK esperado."
  exit 3
fi

cp "$APK" "$ROOT_DIR/$OUT_NAME"
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  printf 'version=%s\ncode=%s\n' "$VERSION_NAME" "$VERSION_CODE" >> "$GITHUB_OUTPUT"
fi
echo
echo "SUCCESS:"
echo "$ROOT_DIR/$OUT_NAME"
