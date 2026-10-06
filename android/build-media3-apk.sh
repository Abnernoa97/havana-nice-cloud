#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

GRADLE_VERSION="8.9"
OUT_NAME="HAVANA-NICE-CLOUD-Media3-v1.1.0-debug.apk"

if [[ -z "${ANDROID_SDK_ROOT:-}" && -n "${ANDROID_HOME:-}" ]]; then
  export ANDROID_SDK_ROOT="$ANDROID_HOME"
fi

if [[ -z "${ANDROID_SDK_ROOT:-}" ]]; then
  echo "ERROR: ANDROID_SDK_ROOT/ANDROID_HOME no está configurado."
  echo "Abre este proyecto con Android Studio una vez o configura el Android SDK antes de compilar."
  exit 2
fi

if ! command -v java >/dev/null 2>&1; then
  echo "ERROR: Java no está instalado. Se requiere JDK 17 o superior."
  exit 2
fi

JAVA_MAJOR="$(java -version 2>&1 | awk -F[\".] '/version/ {print ($2=="1"?$3:$2)}' | head -1)"
if [[ -n "$JAVA_MAJOR" && "$JAVA_MAJOR" -lt 17 ]]; then
  echo "ERROR: Se requiere JDK 17 o superior. Detectado: $JAVA_MAJOR"
  exit 2
fi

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

echo "Compilando HAVANA NICE CLOUD Android + Media3..."
run_gradle --no-daemon --stacktrace :app:assembleDebug

APK="$ROOT_DIR/app/build/outputs/apk/debug/app-debug.apk"
if [[ ! -f "$APK" ]]; then
  echo "ERROR: Gradle terminó pero no apareció el APK esperado."
  exit 3
fi

cp "$APK" "$ROOT_DIR/$OUT_NAME"
echo
echo "SUCCESS:"
echo "$ROOT_DIR/$OUT_NAME"
