import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Preserved from the retired Vivo Media3 experimental workflow.
// Synthetic source contracts: no APK publish, Worker deploy, phone or cloud access.
const android = readFileSync('android/app/build.gradle', 'utf8');
const video = readFileSync('android/app/src/main/java/com/havananice/cloud/NativeVideoActivity.kt', 'utf8');
const buildScript = readFileSync('android/build-media3-apk.sh', 'utf8');
const apkWorkflow = readFileSync('.github/workflows/android-apk.yml', 'utf8');

test('Vivo V2333 codec recovery is scoped, bounded and releases its surface', () => {
  for (const guard of [
    'Build.MODEL.equals("V2333", ignoreCase = true)',
    'forceDisableMediaCodecAsynchronousQueueing()',
    'hasReleasedCodecSurfaceError(error)',
    'softwareFallbackAttemptedKeys.contains(item.key)',
    'onPlayerError(error: PlaybackException)',
    'playerView.player = null',
    'player.release()',
    'MediaCodecSelector.PREFER_SOFTWARE',
  ]) {
    assert(video.includes(guard), 'Vivo Media3 guard missing: ' + guard);
  }
});

test('Android Media3 APK build contract is consistent with production workflow', () => {
  const versionCode = Number(android.match(/versionCode\s+(\d+)/)?.[1]);
  assert(Number.isInteger(versionCode) && versionCode >= 17, 'do not roll back Android versionCode');
  const output = buildScript.match(/OUT_NAME="([^"]+\.apk)"/)?.[1];
  assert(output?.startsWith('HAVANA-NICE-CLOUD-Media3-'), 'expected Media3 APK build output');
  assert(apkWorkflow.includes(output), 'Android APK workflow must reference the actual build name');
  assert(android.includes('androidx.media3:media3-exoplayer:'), 'Media3 ExoPlayer dependency missing');
  assert(android.includes('androidx.media3:media3-ui:'), 'Media3 UI dependency missing');
  assert(apkWorkflow.includes('bash build-media3-apk.sh'), 'Android build job must remain connected');
});
