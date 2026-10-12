import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The actual behavior of failure categories is tested by native JUnit.
// This contract locks down integration and prohibits destructive side effects.
const player = readFileSync('android/app/src/main/java/com/havananice/cloud/NativeVideoActivity.kt','utf8');
const recovery = readFileSync('android/app/src/main/java/com/havananice/cloud/VideoPlaybackRecovery.kt','utf8');
const nativeTests = readFileSync('android/app/src/test/java/com/havananice/cloud/VideoPlaybackRecoveryTest.kt','utf8');

assert(player.includes('ConnectivityManager.NET_CAPABILITY_VALIDATED') ||
       player.includes('NetworkCapabilities.NET_CAPABILITY_VALIDATED'),
       'network return must be confirmed by Android');
assert(player.includes('registerDefaultNetworkCallback(networkCallback)') &&
       player.includes('unregisterNetworkCallback(networkCallback)'),
       'network observer must obey activity lifecycle');
assert(player.includes('VideoPlaybackRecovery.classify('),
       'offline, network and codec errors must be distinguished');
assert(player.includes('VideoPlaybackRecovery.shouldAutoRetryAfterReconnect('),
       'automatic retry must be bounded');
assert(player.includes('player.seekTo(currentIndex, 0L)') &&
       player.includes('player.prepare()'), 'retry must target original video, not adjacent');
assert(player.includes('handler.postDelayed(firstFrameWatchdog, 60_000L)') &&
       player.includes('handler.removeCallbacks(firstFrameWatchdog)'),
       'indefinite initial spinner must be bounded and callbacks cancelled');
assert(player.includes('waitingForNetworkRecovery = false'),
       'switching media must disarm stale auto-retry');
assert(player.includes('if (nextIndex != currentIndex) {') &&
       player.includes('networkRecoveryRetried = false'),
       'repreparing the same video must not reset the single automatic reconnect attempt');
assert(player.includes('playIndicator.setOnClickListener { togglePlayback() }'),
       'normal playback button must be restored after failures/transitions');
assert(player.includes('setMediaCodecSelector(MediaCodecSelector.PREFER_SOFTWARE)'),
       'legacy single software codec fallback must remain');
assert(player.includes('File(cacheDir, "hn_video_cache")') &&
       player.includes('LeastRecentlyUsedCacheEvictor(512L * 1024L * 1024L)'),
       'existing video cache remains unchanged');
assert(!/deleteRecursively|simpleCache\.removeResource|simpleCache\.release\(\).*delete|File\(cacheDir, "hn_video_cache"\)\.delete/.test(player),
       'do not delete working videos or user data');
assert(!/fetch\s*\(|cache\.put|cache\.delete|ctx\.storage/.test(recovery),
       'classification must remain pure');
assert(nativeTests.includes('offlineNeverBecomesCodecDiagnosis') &&
       nativeTests.includes('unsupportedHdrIsConfirmedOnlyAfterSoftwareFallback') &&
       nativeTests.includes('onlyNetworkFailuresCanAutoRetryOnce'));
console.log('PASS: native video reconnect integration, no cache purging, bounded retry, restored controls, lifecycle observers.');
