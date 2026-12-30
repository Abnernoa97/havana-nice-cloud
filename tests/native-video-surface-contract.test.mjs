import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Preserved from the retired Vivo Media3 experimental workflow.
// Synthetic source contracts: no APK publish, Worker deploy, phone or cloud access.
const android = readFileSync('android/app/build.gradle', 'utf8');
const video = readFileSync('android/app/src/main/java/com/havananice/cloud/video/NativeVideoActivity.kt', 'utf8');
const events = readFileSync('android/app/src/main/java/com/havananice/cloud/video/NativeVideoEvents.kt', 'utf8');
const factory = readFileSync('android/app/src/main/java/com/havananice/cloud/video/NativeVideoPlayerFactory.kt', 'utf8');
const layout = readFileSync('android/app/src/main/java/com/havananice/cloud/video/NativeVideoLayout.kt', 'utf8');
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
    assert((video + factory + layout + events).includes(guard), 'Vivo Media3 guard missing: ' + guard);
  }
});

test('Android Media3 APK build contract is consistent with production workflow', () => {
  const versionCode = Number(android.match(/versionCode\s+(\d+)/)?.[1]);
  assert(Number.isInteger(versionCode) && versionCode >= 17, 'do not roll back Android versionCode');
  const output = buildScript.match(/OUT_NAME="([^"]+\.apk)"/)?.[1];
  assert(output?.startsWith('HAVANA-NICE-CLOUD-Media3-'), 'expected Media3 APK build output');
  // The versioned local export and the CI artifact both originate from
  // the exact Gradle output. CI no longer repeats the versioned filename.
  assert.equal(output, 'HAVANA-NICE-CLOUD-Media3-v' + '$' + '{VERSION_NAME}-debug.apk');
  assert(buildScript.includes('APK="$ROOT_DIR/app/build/outputs/apk/debug/app-debug.apk"'));
  assert(buildScript.includes('cp "$APK" "$ROOT_DIR/$OUT_NAME"'));
  assert(apkWorkflow.includes('cp app/build/outputs/apk/debug/app-debug.apk HAVANA-NICE-CLOUD-latest.apk'));
  assert(apkWorkflow.includes("versionCode='$EXPECTED_CODE' versionName='$EXPECTED_VERSION'"));
  assert(apkWorkflow.includes('HAVANA-NICE-CLOUD-v' + '$' + '{{ steps.apk.outputs.version }}-debug'));
  assert(android.includes('androidx.media3:media3-exoplayer:'), 'Media3 ExoPlayer dependency missing');
  assert(android.includes('androidx.media3:media3-ui:'), 'Media3 UI dependency missing');
  assert(apkWorkflow.includes('bash build-media3-apk.sh'), 'Android build job must remain connected');
});


test('video helpers preserve Activity lifecycle and keep decoder policy separate',()=>{
 assert(video.includes('NativeVideoPlayerFactory.buildPlayer(this, mediaSourceFactory,'));
 assert(video.includes('NativeVideoPlayerFactory.shouldTrySoftwareDecoderFallback(error, playlistItems.getOrNull(currentIndex), softwareFallbackAttemptedKeys)'));
 assert(!video.includes('private fun parsePlaylist('));
 assert(!factory.includes('player.release()'));
 assert(!factory.includes('CookieManager'));
});


test('fatal error and immersive mode are presentation-only native modules',()=>{
 const activity=readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/video/NativeVideoActivity.kt',import.meta.url),'utf8');
 const presentation=readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/video/NativeVideoPresentation.kt',import.meta.url),'utf8');
 assert.match(activity,/NativeVideoPresentation.showFatalError\(this, error, ::dp\)/);
 assert.match(activity,/NativeVideoPresentation.enterImmersiveMode\(window\)/);
 assert.match(presentation,/activity.finish\(\)/);
 assert.match(presentation,/BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE/);
 assert.match(presentation,/SYSTEM_UI_FLAG_IMMERSIVE_STICKY/);
 assert.doesNotMatch(presentation,/ExoPlayer|CookieManager|CacheDataSource|\.release\(/);
});


test('video Activity retains player/cache lifecycle while layout owns rendering and factory owns load control',()=>{
 const source=readFileSync('android/app/src/main/java/com/havananice/cloud/video/NativeVideoSources.kt','utf8');
 assert.match(video,/NativeVideoSources.network\(this, mediaCookie\) \{ simpleCache = it \}/);
 assert.ok(source.indexOf('onCacheOpened(simpleCache)')<source.indexOf('CacheDataSource.Factory()'));
 assert.match(video,/runCatching \{ simpleCache.release\(\) \}/);
 assert.match(video,/FileDataSource.Factory\(\)/);
 assert.equal((video.match(/NativeVideoPlayerFactory.createLoadControl\(\)/g)||[]).length,2);
 assert.equal((factory.match(/setBufferDurationsMs\(/g)||[]).length,1);
 assert.match(factory,/15_000,\s+50_000,\s+750,\s+1_500,/);
 assert.match(factory,/setBackBuffer\(15_000, true\)/);
 assert.match(video,/layout.resetChrome\(item, currentIndex, playlistItems.size\)/);
 assert.match(video,/layout.renderControls\(visible\)/);
 assert.match(video,/layout.renderProgress\(duration, position, buffered\)/);
 assert.match(layout,/seekBar.secondaryProgress = \(\(buffered \* 1000L\) \/ duration\)/);
 assert.match(video,/if \(!::player.isInitialized \|\| userSeeking\) return/);
});


test('Media3 events preserve UI and diagnostics while recovery decisions remain in Activity',()=>{
 assert.match(video,/player.addListener\(NativeVideoEvents\(/);
 assert.match(events,/override fun onPlayerError\(error: PlaybackException\)/);
 assert.ok(events.indexOf('VideoDiagnostics.recordPlayerError(context, error)')<events.indexOf('playerError(error)'));
 assert.match(events,/markFirstFrame\(\)\s+posterView.visibility = View.GONE/);
 assert.match(video,/markFirstFrame = \{ firstFrameRendered = true; if \(player === owner\) finishFrameTiming\("first-frame"\) \}/);
 assert.match(events,/itemTransition\(\)/);
 assert.match(video,/currentIndex = player.currentMediaItemIndex.coerceIn/);
 assert.doesNotMatch(events,/ExoPlayer|\.release\(|NativeOriginalPlayback|retryWithSoftwareDecoder/);
 assert.equal((video.match(/NativeVideoPlayerFactory.mediaItems\(playlistItems\)/g)||[]).length,2);
 assert.match(factory,/\.setMediaId\(item.key\)\s+\.setUri\(item.url\)/);
});


test('video layout never retains the released initial player outside PlayerView',()=>{
 assert.doesNotMatch(layout,/private val player:\s*ExoPlayer/);
 assert.match(layout,/fun build\(initialPlayer: ExoPlayer\): FrameLayout/);
 assert.match(layout,/player = initialPlayer/);
 assert.match(video,/val root = layout.build\(player\)/);
 assert.ok(video.indexOf('playerView.player = null')<video.indexOf('oldPlayer.release()'));
 assert.ok(video.indexOf('oldPlayer.release()')<video.indexOf('playerView.player = player'));
});


test('authenticated video transport denies redirects and validates every upstream request before network I/O',()=>{
 const source=readFileSync('android/app/src/main/java/com/havananice/cloud/video/NativeVideoSources.kt','utf8');
 assert.match(android,/androidx.media3:media3-datasource-okhttp:1\.10\.1/);
 assert.match(source,/OkHttpDataSource.Factory\(httpClient\(\)\)/);
 assert.match(source,/\.connectTimeout\(15_000, TimeUnit.MILLISECONDS\)/);
 assert.match(source,/\.readTimeout\(45_000, TimeUnit.MILLISECONDS\)/);
 assert.match(source,/\.followRedirects\(false\)/);
 assert.match(source,/\.followSslRedirects\(false\)/);
 assert.ok(source.indexOf('NativeUrlPolicy.mediaUrl(request.url.toString()) == null')<source.indexOf('chain.proceed(request)'));
 assert.match(source,/throw IOException\("Origen de vídeo no autorizado."\)/);
 assert.match(source,/put\("Cookie", mediaCookie\)/);
 assert.match(source,/put\("Accept-Encoding", "identity"\)/);
 assert.match(source,/LeastRecentlyUsedCacheEvictor\(512L \* 1024L \* 1024L\)/);
 assert.doesNotMatch(source,/DefaultHttpDataSource|setAllowCrossProtocolRedirects/);
});

test('D5 Drime network video retains requested play/pause across buffering and Activity stop, without altering Google network playback',()=>{
 assert.match(video,/private fun drimeNetworkVideo\(\): Boolean = originalGrant == null &&\s*playlistItems.getOrNull\(currentIndex\)\?\.key\?\.startsWith\("drime:"\) == true/);
 assert.match(video,/private fun playbackIntent\(\): Boolean = if \(drimeNetworkVideo\(\) \|\| originalGrant != null\)\s*player.playWhenReady && player.playerError == null && player.playbackState != Player.STATE_ENDED\s*else player.isPlaying/);
 assert.match(video,/if \(playbackIntent\(\)\) \{\s*player.pause\(\)/);
 assert.match(video,/resumeOnStart = playbackIntent\(\)\s*player.pause\(\)/);
 assert.match(video,/outState.putBoolean\(STATE_PLAYING, playbackIntent\(\)\)/);
 assert.match(video,/if \(resumeOnStart && ::player.isInitialized\) \{\s*player.play\(\)/);
 assert.match(video,/if \(originalGrant != null\) finish\(\)/);
 assert.match(video,/player.prepare\(\)\s*player.play\(\)/);
});

test('D5 explicit Drime connection retry preserves the same video and position and releases stale button ownership',()=>{
 const start=video.indexOf('private fun offerDrimeConnectionRetry('),end=video.indexOf('private fun showPlaybackError(',start);
 assert.ok(start>0&&end>start);
 const retry=video.slice(start,end);
 assert.match(retry,/!drimeNetworkVideo\(\) \|\| error !is PlaybackException/);
 assert.match(retry,/ERROR_CODE_IO_NETWORK_CONNECTION_FAILED/);
 assert.match(retry,/ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT/);
 assert.doesNotMatch(retry,/ERROR_CODE_IO_BAD_HTTP_STATUS|postDelayed|Thread\{|setMediaItems\(/);
 assert.match(retry,/failedPlayer.currentMediaItemIndex != failedIndex/);
 assert.match(retry,/player !== failedPlayer/);
 assert.match(retry,/currentIndex != failedIndex \|\| playlistItems.getOrNull\(currentIndex\)\?\.key != failedKey/);
 assert.match(retry,/val retryPosition = failedPlayer.currentPosition.coerceAtLeast\(0L\)/);
 assert.match(retry,/restoreDrimeRetryButton\(\)\s*runCatching \{\s*player.seekTo\(failedIndex, retryPosition\)\s*player.prepare\(\)\s*player.play\(\)/);
 assert.match(video,/private fun restoreDrimeRetryButton\(\) \{\s*if \(!drimeRetryButton\) return\s*drimeRetryButton = false\s*playIndicator.setOnClickListener \{ togglePlayback\(\) \}/);
 assert.match(video,/private fun refreshVideoChrome\(\) \{[\s\S]*?restoreDrimeRetryButton\(\)/);
 assert.match(video,/if \(resumeAfterDrimeError && player.playbackState == Player.STATE_IDLE\) player.prepare\(\)/);
 assert.match(video,/if \(offerDrimeConnectionRetry\(error\)\) return/);
});

test('D6 native frame metrics are bounded anonymous process counters, not file or network telemetry',()=>{
 const d=readFileSync('android/app/src/main/java/com/havananice/cloud/diagnostics/VideoDiagnostics.kt','utf8');
 const b=readFileSync('android/app/src/main/java/com/havananice/cloud/bridges/NativeDiagnosticsBridge.kt','utf8');
 const m=d.slice(d.indexOf('private data class FrameBucket'),d.indexOf('@Volatile'));
 assert.match(m,/bucket.recent.size > 128/);
 assert.match(m,/outcome !in listOf\("first-frame", "audio-ready", "error", "aborted"\)/);
 assert.match(m,/provider !in listOf\("google", "drime"\)/);
 assert.doesNotMatch(m,/SharedPreferences|File\(|fetch|mediaId|remoteId|\\.url/);
 assert.match(video,/finishFrameTiming\("aborted"\)\s*val item = playlistItems.getOrNull/);
 assert.match(video,/beginFrameTiming\(\)\s*refreshVideoChrome\(\)/);
 assert.match(video,/if \(player === owner\) finishFrameTiming\("error"\)/);
 assert.match(b,/fun getPlaybackMetrics\(\): String \{\s*val generation = context.trustedNativePageGeneration\(\) \?: return ""/);
 assert.match(b,/return report.takeIf \{ context.isCurrentNativePage\(generation\) \}.orEmpty\(\)/);
});

test('private multimedia uses local wake mode and requested playback intent, without changing online policy',()=>{
 assert.match(factory,/setWakeMode\(if \(privateFile\) C.WAKE_MODE_LOCAL else C.WAKE_MODE_NETWORK\)/);
 assert.equal((video.match(/privateFile = originalGrant != null/g)||[]).length,2);
 assert.match(video,/localPlaybackIntent = \{ if \(originalGrant != null\) playbackIntent\(\) else null \}/);
 assert.match(events,/override fun onPlayWhenReadyChanged[\s\S]*?localPlaybackIntent\(\)\?\.let/);
 assert.match(events,/if \(localPlaybackIntent\(\) \?: isPlaying\)/);
 assert.match(video,/if \(!isLocalAudio\(\)\) handler.postDelayed\(hideControls, 2_500\)/);
 assert.match(video,/finishFrameTiming\("audio-ready"\)/);
 assert.match(video,/currentOwner = \{ player === owner && !isFinishing && !isDestroyed \}/);
 for(const event of ['onRenderedFirstFrame','onPlayerError','onMediaItemTransition','onPlaybackStateChanged','onIsPlayingChanged','onPlayWhenReadyChanged']){
  assert.match(events,new RegExp(String.raw`override fun ${event}[^
]*\{\s*if \(!currentOwner\(\)\) return`));
 }
});

test('local grant tolerates only loss of connectivity, not a new unvalidated connection or revoked session',()=>{
 const playback=readFileSync('android/app/src/main/java/com/havananice/cloud/offline/NativeOriginalPlayback.kt','utf8');
 assert.match(playback,/if\(offlineSeen\|\|current!=initial\)/);
 assert.match(playback,/if\(ended\)return false/);
 assert.match(playback,/if\(current==null\)\{\s*offlineSeen=true\s*return true/);
 assert.match(playback,/grant.connectionWindow.allows\(network.connectionIdentity\(\)\)/);
 assert.match(playback,/val cookie = network.sessionCookie\(\) \?: return false/);
 assert.match(playback,/copy.expires > System.currentTimeMillis\(\)/);
 assert.match(playback,/NativeOriginalSelection.fingerprint\(cookie\) == copy.binding/);
 assert.match(playback,/originals.playbackEpoch == copy.epoch/);
 assert.match(playback,/copy.file.isFile && copy.file.length\(\) == copy.bodyBytes/);
 assert.match(playback,/auth.matchesCatalog\(copy.media,binding\)/);
});

test('isolated native lab exercises actual private Activity with HD and AAC receipts and no network', () => {
 const lab=readFileSync('tests/fixtures/native-photo-lab/NativePhotoLabInstrumentation.kt','utf8');
 const workflow=readFileSync('.github/workflows/native-photo-isolated-lab.yml','utf8');
 const prepare=readFileSync('tests/fixtures/native-photo-lab/prepare.py','utf8');
 assert.match(workflow,/original-grant original-player original-reopen/);
 assert.match(workflow,/SN06D_PRIVATE_PLAYER:/);
 assert.match(prepare,/hd-video\.mp4\.b64/);
 assert.match(lab,/Intent\(app,NativeVideoActivity::class\.java\)[\s\S]*?EXTRA_ORIGINAL_GRANT,token/);
 assert.match(lab,/f\.width==1280&&f\.height==720&&f\.sampleMimeType=="video\/avc"/);
 assert.match(lab,/f\.sampleMimeType=="audio\/mp4a-latm"/);
 assert.match(lab,/inventory\.hasVerifiedCopy\(media,binding\)/);
 assert.match(lab,/SN06D_GRANT_REOPEN:3 verified/);
});
