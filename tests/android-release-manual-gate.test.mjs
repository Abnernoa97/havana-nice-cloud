import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../.github/workflows/android-apk.yml', import.meta.url), 'utf8');
const release = readFileSync(new URL('../.github/workflows/android-direct-release.yml', import.meta.url), 'utf8');
const publisher = readFileSync(new URL('../scripts/publish-android-apk.sh', import.meta.url), 'utf8');
test('Ordinary Android builds never publish; explicit approved batch owns releases', () => {
  assert.match(source, /android\/\*\*/);
  assert.doesNotMatch(source, /gh release upload/);
  assert.match(release, /releases\/android-batch\.json/);
  assert.match(release, /workflow_dispatch:/);
  assert.match(publisher, /\.approved == true/);
  assert.match(publisher, /TAG=android-current/);
  assert.match(publisher, /gh release upload "\$TAG"/);
  assert.doesNotMatch(publisher, /gh release upload android-latest/);
  assert.match(publisher, /Signing certificate mismatch\. No release assets changed/);
  assert.match(publisher, /deviceInstallationConfirmed == true/);
  assert.match(publisher, /HAVANA-NICE-CLOUD-previous\.apk/);
  assert.match(publisher, /sha256sum -c SHA256SUMS\.txt/);
  assert.match(publisher, /test "\$CODE" -gt "\$OLD_CODE"/);
});
test('Android CI explicitly binds the original key and verifies the resulting APK certificate', () => {
  const gradle = readFileSync(new URL('../android/app/build.gradle', import.meta.url), 'utf8');
  assert.match(source, /HNC_SIGNING_KEYSTORE=.*debug\.keystore/);
  assert.match(gradle, /System\.getenv\('HNC_SIGNING_KEYSTORE'\)/);
  assert.match(gradle, /signingConfigs\.debug\.storeFile = original/);
  assert.match(gradle, /buildTypes\.debug\.signingConfig = signingConfigs\.debug/);
  assert.match(source, /diff "\$RUNNER_TEMP\/expected-cert" "\$RUNNER_TEMP\/apk-cert"/);
});
