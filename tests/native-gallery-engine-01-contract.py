#!/usr/bin/env python3
"""CI-only static safety proof for Native Gallery Engine 01.

This does not constitute an on-device performance or auth-security test.
"""
from pathlib import Path
import re

root=Path(__file__).resolve().parents[1]
main=(root/"android/app/src/main/java/com/havananice/cloud/MainActivity.kt").read_text()
gradle=(root/"android/app/build.gradle").read_text()
engine=(root/"android/app/src/main/java/com/havananice/cloud/NativeGalleryWebViewClient.kt").read_text()
cache=(root/"android/app/src/main/java/com/havananice/cloud/NativeGalleryThumbCache.kt").read_text()
pilot=(root/"android/app/src/nativePilot/AndroidManifest.xml").read_text()
routes=(root/"android/app/src/main/java/com/havananice/cloud/NativeGalleryRoutePolicy.kt").read_text()
image_store=(root/"android/app/src/main/java/com/havananice/cloud/NativeGalleryImageStore.kt").read_text()
bitmap_engine=(root/"android/app/src/main/java/com/havananice/cloud/NativePhotoBitmapEngine.kt").read_text()
identity=(root/"android/app/src/main/java/com/havananice/cloud/NativeGalleryImageIdentity.kt").read_text()
security=(root/"android/app/src/main/java/com/havananice/cloud/NativeGallerySessionFreshness.kt").read_text()
image_overlay=(root/"android/app/src/main/java/com/havananice/cloud/NativePhotoOverlayController.kt").read_text()
chrome_policy=(root/"android/app/src/main/java/com/havananice/cloud/NativePhotoChromeTouchPolicy.kt").read_text()
video=(root/"android/app/src/main/java/com/havananice/cloud/NativeVideoActivity.kt").read_text()
video_policy=(root/"android/app/src/main/java/com/havananice/cloud/NativeVideoCachePolicy.kt").read_text()
video_timing=(root/"android/app/src/main/java/com/havananice/cloud/NativeVideoStartupTiming.kt").read_text()
poster_policy=(root/"android/app/src/main/java/com/havananice/cloud/NativeVideoPosterPolicy.kt").read_text()

assert "val nativeGalleryClient = NativeGalleryWebViewClient(applicationContext, nativePhotoSecret)" in main
assert "webViewClient = nativeGalleryClient" in main
assert "ServiceWorkerController.getInstance().setServiceWorkerClient(" in main
assert "nativeGalleryClient.interceptThumbnail(request)" in main
assert "BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED" in engine
assert "if (!BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED || request == null) return null" in engine
assert "applicationIdSuffix '.nativepilot'" in gradle
assert gradle.count("NATIVE_GALLERY_ENGINE_ENABLED', 'false'") == 2
assert gradle.count("NATIVE_GALLERY_ENGINE_ENABLED', 'true'") == 1
assert "nativePilot {" in gradle and "initWith debug" in gradle
assert 'HAVANA CLOUD · NATIVO LAB' in pilot
assert "android:label" not in main
assert "android.permission" not in pilot
assert 'request.method != "GET"' in engine
assert '/api/media/[^/]+/thumbnail' in routes
assert '/api/media/[^/]+/preview' in routes
assert 'scheme != "https"' in routes
assert 'host.equals(expectedHost, ignoreCase = true)' in routes
assert 'NativeGalleryRoutePolicy.classify(' in engine
assert 'classifyImage(request.url)' in engine
assert 'DISPLAY_PREVIEW' in routes
assert 'privateImages = NativeGalleryImageStore.get(context)' in engine
assert 'File(cacheRoot, "hn-native-gallery-previews-pilot-v1")' in image_store
assert 'maxBytes = 64L * 1024 * 1024' in image_store
assert 'maxEntryBytes = 6 * 1024 * 1024' in image_store
assert 'MAX_PREVIEW_BYTES = 6 * 1024 * 1024' in engine
assert 'CookieManager.getInstance().getCookie(AppConfig.BASE_URL)' in engine
assert 'NativeGalleryImageIdentity.session(cookies)' in engine
assert '.followRedirects(false)' in engine
assert 'cache.write(key, complete, session)' in engine
assert 'cache.read(key, session)' in engine
assert 'NativeGalleryImageIdentity.imageKey(tier, session, url)' in engine
assert 'hn-native-image-v2' in identity
assert 'NativePhotoDecodeSizing.sampleSize(' in bitmap_engine
assert 'requestCachedPreview(' in bitmap_engine
assert 'ThreadPoolExecutor(' in bitmap_engine
assert 'NativeGalleryRoutePolicy.Tier.DISPLAY_PREVIEW' in bitmap_engine
assert 'privateImages.verifier.verifyWhenStale(session, cookies)' in engine
assert 'NativeGalleryAuthVerifier(' in image_store
verifier=(root/"android/app/src/main/java/com/havananice/cloud/NativeGalleryAuthVerifier.kt").read_text()
auth_status=(root/"android/app/src/main/java/com/havananice/cloud/NativeGalleryAuthStatusPolicy.kt").read_text()
assert '"/api/auth/status"' in verifier
assert 'followRedirects(false)' in verifier
assert 'response.peekBody(512).string()' in verifier
assert 'NativeGalleryAuthStatusPolicy.permits(' in verifier
assert '"authenticated"' in auth_status
assert 'privateImages.authorization.revoke(session)' in engine
assert 'privateImages.authorization.verifiedByAuthenticatedResponse(session)' in engine
assert 'imageStore.authorization.recentlyAuthorized(session)' in bitmap_engine
assert 'recentlyAuthorized(candidate: String)' in security
# Next-gen swipe code must exist ONLY in the experimental build variant.
pilot_swipe_model=(root/"android/app/src/nativePilot/java/com/havananice/cloud/NativePilotSwipePhysics.kt").read_text()
pilot_swipe_view=(root/"android/app/src/nativePilot/java/com/havananice/cloud/NativePilotPhotoSwipeView.kt").read_text()
pilot_swipe_tests=(root/"android/app/src/test/java/com/havananice/cloud/NativePilotSwipePhysicsTest.kt").read_text()
assert 'internal object NativePilotSwipePhysics' in pilot_swipe_model
assert 'fun dragOffset(' in pilot_swipe_model
assert 'fun destination(' in pilot_swipe_model
assert 'internal class NativePilotPhotoSwipeView' in pilot_swipe_view
assert 'override fun onDraw(canvas: Canvas)' in pilot_swipe_view
assert 'MotionEvent.ACTION_MOVE' in pilot_swipe_view
assert 'onMoveCommitted' in pilot_swipe_view
assert 'followsFingerOnEveryMoveWithoutWaitingForRelease' in pilot_swipe_tests
assert 'preventsSwipeIntoMissingOrUnverifiedNeighbors' in pilot_swipe_tests
# Ignore explanatory comments: reject actual imports/usage, not a sentence
# saying that this pilot-only component does NOT use WebView.
pilot_executable = re.sub(
    r'/\\*.*?\\*/', '', pilot_swipe_model + pilot_swipe_view,
    flags=re.DOTALL,
)
pilot_executable = re.sub(r'//[^\\n]*', '', pilot_executable)
for forbidden in ('CookieManager', 'HttpURLConnection', 'MediaStore',
                  'setContentView', 'startActivity', 'OkHttp', 'WebView'):
    assert forbidden not in pilot_executable, forbidden
assert 'NativePhotoChromeTouchPolicy.shouldPassToWeb(' in image_overlay
assert 'webView.dispatchTouchEvent(event)' in image_overlay
assert 'topFraction + bottomFraction >= 0.7' in chrome_policy
assert 'revokeAndErasePilotImageEntries(cookieHeader)' in image_overlay
assert 'clearOwnEntriesOnLogout()' in image_store
assert 'NativePhotoLogoutGuard()' in image_store
assert 'loggedOut.block(NativeGalleryImageIdentity.session(cookieHeader))' in image_store
assert 'privateImages.mayUseNativeCache(session)' in engine
assert 'privateImages.mayUseNativeCache(session)' in (root/"android/app/src/main/java/com/havananice/cloud/NativeGalleryWebViewClient.kt").read_text()
assert 'imageStore.mayUseNativeCache(session)' in bitmap_engine
assert 'suspendAuthorization()' in image_store
assert 'fun beginLogout(authorization: String)' in (root/"android/app/src/main/java/com/havananice/cloud/NativePhotoBridge.kt").read_text()
assert 'nativePhotoOverlay?.revokeSessionOnExplicitLogout()' in main
assert 'nativePhotoOverlay?.suspendPrivateImageDisplay()' in main
assert 'if (!BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED' in video
assert 'recoverTransientVideoOnce(error)' in video
assert 'videoRetryAfterHeader(error)' in video
assert 'retryAfterHeader = videoRetryAfterHeader(error)' in video
assert 'cause.headerFields.entries.firstOrNull' in video
assert 'networkRecoveryAttemptedKeys.add(video.key)' in video
# A production-only cache from 1.1.13 must NOT be reused by an experimental
# login with another session; nativePilot uses its own private session namespace.
assert 'NativeVideoCachePolicy.privateDirectoryName(mediaCookie)' in video
assert 'NativeVideoCachePolicy.MAX_PILOT_SESSION_BYTES' in video
assert 'video:pilot_cache_disabled_no_session' in video
assert 'hn_video_cache_nativepilot_v2_' in video_policy
assert 'MAX_PILOT_SESSION_BYTES = 96L * 1024L * 1024L' in video_policy
assert 'nativeVideoTiming.firstFrame(SystemClock.elapsedRealtime())' in video
assert 'NativeVideoStartupTiming()' in video
assert 'firstFrameRecorded' in video_timing
assert 'NativeVideoPosterPolicy.allow(rawUrl, AppConfig.BASE_URL)' in video
assert 'instanceFollowRedirects = false' in video
assert 'pilotPosterRequest?.cancel(true)' in video
assert 'maxBytes = 3 * 1024 * 1024' in video
assert 'ThreadPoolExecutor(' in video
assert 'resolved.rawUserInfo != null' in poster_policy
assert 'resolved.rawFragment != null' in poster_policy
assert 'Regex("^/api/media/[^/]+/(thumbnail|preview)$")' in poster_policy
assert 'isLegacyOriginal' in engine
assert '"LEGACY-ORIGINAL"' in engine
assert 'client.newCall' in engine
assert 'internal fun interceptThumbnail(request: WebResourceRequest?)' in engine
assert '"Cache-Control" to "no-store"' in engine
assert 'return null' in engine
assert 'MAX_THUMBNAIL_BYTES = 3 * 1024 * 1024' in cache
assert '48L * 1024 * 1024' in cache
assert '5L * 60L * 1000L' in cache
assert 'context.applicationContext.cacheDir' in image_store
# Search Kotlin executable text, not explanatory comments in safety docs.
executable = re.sub(r'/\*.*?\*/', '', main+engine+cache, flags=re.DOTALL)
executable = re.sub(r'//[^\n]*', '', executable)
for dangerous in ['MediaStore', 'Environment.DIRECTORY_PICTURES', 'Environment.DIRECTORY_DCIM',
                  'publicDownloads','clearAllOfflineData','deleteDatabase','removeAllCookies',
                  'getExternalFilesDir', 'contentResolver.delete','https://drive.google.com']:
    assert dangerous not in executable, dangerous
print('PASS: Android native image engine; official builds OFF; pilot ON; thumbnails and display previews only, originals/videos excluded; cookie-scoped 48+64 MiB private cache.')
print('NOTE: physical device benchmarks and live auth/session boundary testing pending.')
