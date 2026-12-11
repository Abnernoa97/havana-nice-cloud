#!/usr/bin/env bash
set -euo pipefail
MANIFEST=releases/android-batch.json
jq -e '.approved == true and .releaseMode == "explicit-batch" and .package == "com.havananice.cloud"' "$MANIFEST" >/dev/null
VERSION=$(jq -er '.version' "$MANIFEST")
CODE=$(jq -er '.versionCode' "$MANIFEST")
RUN=$(jq -er '.buildRun' "$MANIFEST")
QA=$(jq -er '.qualityRun' "$MANIFEST")
ARTIFACT=$(jq -er '.artifact' "$MANIFEST")
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$CODE" =~ ^[0-9]+$ && "$RUN" =~ ^[0-9]+$ && "$QA" =~ ^[0-9]+$ ]]
VARIANT=$(jq -r '.variant // "debug"' "$MANIFEST")
case "$VARIANT" in
  debug)
    grep -Fx "        versionName '$VERSION'" android/app/build.gradle
    grep -Fx "        versionCode $CODE" android/app/build.gradle
    EXPECTED_WORKFLOW='Android APK'
    ;;
  non-debug)
    jq -e --arg version "$VERSION" --argjson code "$CODE" '.version == $version and .versionCode == $code and .package == "com.havananice.cloud"' releases/android-hardening-candidate.json >/dev/null
    test "$ARTIFACT" = "HAVANA-CLOUD-v$VERSION-non-debug-candidate"
    EXPECTED_WORKFLOW='Android non-debug candidate (NO RELEASE)'
    ;;
  *) echo 'Unknown APK variant'; exit 1 ;;
esac
build=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$RUN")
quality=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$QA")
jq -e --arg name "$EXPECTED_WORKFLOW" '.name == $name and .conclusion == "success" and .head_branch == "main"' <<< "$build" >/dev/null
jq -e '.name == "HAVANA CLOUD · Main quality gate (NO DEPLOY)" and .conclusion == "success" and .head_branch == "main"' <<< "$quality" >/dev/null
build_sha=$(jq -r .head_sha <<< "$build")
qa_sha=$(jq -r .head_sha <<< "$quality")
# The compiled native source must be identical to the approved current source.
git diff --exit-code "$build_sha" HEAD -- android
if [[ "$VARIANT" == non-debug ]]; then
  git diff --exit-code "$build_sha" HEAD -- releases/android-hardening-candidate.json
fi
git diff --exit-code "$qa_sha" HEAD -- src worker public android integrations package.json package-lock.json vite.config.ts wrangler.jsonc tsconfig.json tsconfig.app.json tsconfig.worker.json tsconfig.node.json
DIR="$RUNNER_TEMP/cloud-release"
mkdir -p "$DIR/new" "$DIR/old" "$DIR/verify"
LATEST=HAVANA-NICE-CLOUD-latest.apk
PREVIOUS=HAVANA-NICE-CLOUD-previous.apk
gh run download "$RUN" --repo "$GITHUB_REPOSITORY" --name "$ARTIFACT" --dir "$DIR/new"
NEW="$DIR/new/$LATEST"
if [[ "$VARIANT" == non-debug ]]; then
  test -s "$DIR/new/HAVANA-CLOUD-non-debug-candidate.apk"
  mv "$DIR/new/HAVANA-CLOUD-non-debug-candidate.apk" "$NEW"
fi
test -s "$NEW"
SDK="${ANDROID_SDK_ROOT:-$ANDROID_HOME}"
TOOLS="$SDK/build-tools/35.0.0"
if [[ ! -x "$TOOLS/apksigner" ]]; then
  "$SDK/cmdline-tools/latest/bin/sdkmanager" "build-tools;35.0.0"
fi
"$TOOLS/apksigner" verify "$NEW"
cert() { "$TOOLS/apksigner" verify --print-certs "$1" | sed -n 's/^Signer #1 certificate SHA-256 digest: //p'; }
test "$(cert "$NEW")" = c6c7520a002a3a69946c812f504da8a67296d2d14e34001b86838b8b8853fc36
"$TOOLS/aapt" dump badging "$NEW" > "$DIR/new-info"
grep -F "package: name='com.havananice.cloud' versionCode='$CODE' versionName='$VERSION'" "$DIR/new-info"
if [[ "$VARIANT" == non-debug ]] && grep -q application-debuggable "$DIR/new-info"; then
  echo "::error::Refusing a debuggable APK for non-debug release"; exit 1
fi
# The device-confirmed 1.1.20 begins a new stable release lineage. Never
# overwrite the October legacy release, which used an incompatible signer.
TAG=android-current
BASELINE=releases/android-signing-baseline.json
jq -e '.deviceInstallationConfirmed == true and .package == "com.havananice.cloud" and .certificateSha256 == "c6c7520a002a3a69946c812f504da8a67296d2d14e34001b86838b8b8853fc36"' "$BASELINE" >/dev/null
BASE_CODE=$(jq -er '.versionCode' "$BASELINE")
BASE_HASH=$(jq -er '.apkSha256' "$BASELINE")
new_cert="$(cert "$NEW")"
test "$new_cert" = "$(jq -er '.certificateSha256' "$BASELINE")"
test "$CODE" -ge "$BASE_CODE"
# Bootstrap only the exact APK that the owner installed successfully.
# A network failure must not be interpreted as permission to replace a tag.
if ! gh release view "$TAG" --repo "$GITHUB_REPOSITORY" >/dev/null 2>&1; then
  test "$CODE" -eq "$BASE_CODE"
  test "$VERSION" = "$(jq -er '.version' "$BASELINE")"
  echo "$BASE_HASH  $NEW" | sha256sum -c -
  (cd "$DIR/new" && sha256sum "$LATEST" > SHA256SUMS.txt)
  gh release create "$TAG" "$NEW" "$DIR/new/SHA256SUMS.txt" --repo "$GITHUB_REPOSITORY" --target "$GITHUB_SHA" --title "HAVANA CLOUD · Android current" --notes "Device-confirmed signing baseline. All subsequent updates require the identical signer, increasing version code, verified quality checks and a preserved previous APK."
  gh release download "$TAG" --repo "$GITHUB_REPOSITORY" --pattern "$LATEST" --pattern SHA256SUMS.txt --dir "$DIR/verify"
  cmp "$NEW" "$DIR/verify/$LATEST"
  (cd "$DIR/verify" && sha256sum -c SHA256SUMS.txt)
  echo "Verified stable Android baseline $VERSION"
  exit 0
fi
gh release download "$TAG" --repo "$GITHUB_REPOSITORY" --pattern "$LATEST" --dir "$DIR/old"
OLD="$DIR/old/$LATEST"
digest=$(gh api "repos/$GITHUB_REPOSITORY/releases/tags/$TAG" --jq '.assets[] | select(.name == "HAVANA-NICE-CLOUD-latest.apk") | .digest')
[[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]
echo "${digest#sha256:}  $OLD" | sha256sum -c -
"$TOOLS/apksigner" verify "$OLD"
old_cert="$(cert "$OLD")"
if [[ "$old_cert" != "$new_cert" ]]; then
  echo "::error::Signing certificate mismatch. No release assets changed."
  exit 1
fi
"$TOOLS/aapt" dump badging "$OLD" > "$DIR/old-info"
grep -F "package: name='com.havananice.cloud'" "$DIR/old-info"
OLD_CODE=$(sed -nE "s/^package:.*versionCode='([0-9]+)'.*/\1/p" "$DIR/old-info")
[[ "$OLD_CODE" =~ ^[0-9]+$ ]]
if [[ "$OLD_CODE" -eq "$CODE" ]]; then
  cmp "$OLD" "$NEW"
  echo 'Exact APK already published; no changes.'
  exit 0
fi
test "$CODE" -gt "$OLD_CODE"
cp "$OLD" "$DIR/new/$PREVIOUS"
(cd "$DIR/new" && sha256sum "$LATEST" "$PREVIOUS" > SHA256SUMS.txt)
# Back up the previous APK and verify it remotely before replacing latest.
gh release upload "$TAG" "$DIR/new/$PREVIOUS" --repo "$GITHUB_REPOSITORY" --clobber
gh release download "$TAG" --repo "$GITHUB_REPOSITORY" --pattern "$PREVIOUS" --dir "$DIR/verify"
cmp "$DIR/new/$PREVIOUS" "$DIR/verify/$PREVIOUS"
gh release upload "$TAG" "$NEW" "$DIR/new/SHA256SUMS.txt" --repo "$GITHUB_REPOSITORY" --clobber
gh release download "$TAG" --repo "$GITHUB_REPOSITORY" --pattern "$LATEST" --pattern SHA256SUMS.txt --dir "$DIR/verify"
cmp "$NEW" "$DIR/verify/$LATEST"
(cd "$DIR/verify" && sha256sum -c SHA256SUMS.txt)
echo "Verified direct APK release $VERSION ($OLD_CODE -> $CODE)"
