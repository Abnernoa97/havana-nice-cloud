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

assert "val nativeGalleryClient = NativeGalleryWebViewClient(applicationContext)" in main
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
assert '/api/media/[^/]+/thumbnail' in engine
assert 'url.scheme != "https"' in engine
assert 'url.host != base.host' in engine
assert 'CookieManager.getInstance().getCookie(AppConfig.BASE_URL)' in engine
assert 'sha256(cookies)' in engine
assert '.followRedirects(false)' in engine
assert 'privateCache.write' in engine
assert 'client.newCall' in engine
assert 'internal fun interceptThumbnail(request: WebResourceRequest?)' in engine
assert '"Cache-Control" to "no-store"' in engine
assert 'return null' in engine
assert 'MAX_THUMBNAIL_BYTES = 3 * 1024 * 1024' in cache
assert '48L * 1024 * 1024' in cache
assert '45_000L' in cache
assert 'context.cacheDir' in engine
# Search Kotlin executable text, not explanatory comments in safety docs.
executable = re.sub(r'/\*.*?\*/', '', main+engine+cache, flags=re.DOTALL)
executable = re.sub(r'/\*.*?\*/', '', main+engine+cache, flags=re.DOTALL)
for dangerous in ['MediaStore', 'Environment.DIRECTORY_PICTURES', 'Environment.DIRECTORY_DCIM',
                  'publicDownloads','clearAllOfflineData','deleteDatabase','removeAllCookies',
                  'getExternalFilesDir', 'contentResolver.delete','https://drive.google.com']:
    assert dangerous not in executable, dangerous
print('PASS: Android native request engine present; official debug/release OFF; isolated pilot ON; read-only thumbnails, cookie scoped, private 48 MiB cache.')
print('NOTE: physical device benchmarks and live auth/session boundary testing pending.')
