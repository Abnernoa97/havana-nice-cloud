#!/usr/bin/env python3
"""No web redesign proof for pilot-only Android photo gestures.

The deployed PWA and all its React components MUST match stable main byte for
byte. Only the Android pilot APK contains the optional interaction adapter.
"""
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
base = sys.argv[1]

for path in ("src/main.tsx", "src/style.css"):
    stable = subprocess.check_output(["git", "show", f"{base}:{path}"], cwd=root)
    actual = (root / path).read_bytes()
    assert actual == stable, f"Web interface modified: {path}"

changed = subprocess.check_output(
    ["git", "diff", "--name-only", base, "HEAD", "--", "src"], cwd=root, text=True
).splitlines()
assert not changed, f"Production PWA files changed unexpectedly: {changed}"

js = (root / "android/app/src/nativePilot/assets/native_photo_hook.js").read_text()
client = (root / "android/app/src/main/java/com/havananice/cloud/NativeGalleryWebViewClient.kt").read_text()
main = (root / "android/app/src/main/java/com/havananice/cloud/MainActivity.kt").read_text()

for token in (
    "hn-native-photo-ready", "hn-native-photo-swipe",
    "hn-native-photo-tap", "hn-native-photo-zoom",
    "native.showPreview(url, ...geometry, pilotSecret)",
    "native.hidePreview(pilotSecret)",
    ".mediaViewerScreen", ".mediaCarousel", ".photoSurface",
    "document.querySelectorAll('[aria-modal=\"true\"]')",
    "if (dialog === viewer) continue;",
    "native.beginLogout(pilotSecret)",
    "target.closest('.galaxySettingsRow.logout')",
    "document.removeEventListener('click', onLogoutTap, true)",
):
    assert token in js, f"Native pilot UI adapter missing: {token}"

assert 'BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED' in client
assert 'appContext.assets.open("native_photo_hook.js")' in client
assert 'page.host != base.host' in client
assert 'photoBridgeNonce' in client
assert '__HN_NATIVE_PHOTO_NONCE__' in client
assert 'viewer.querySelector(\'.viewerTopBar\')' in js
assert 'viewer.querySelector(\'.viewerBottomBar\')' in js
assert 'window.top !== window' in js
assert '"HavanaNativePhotos"' in main
assert 'if (BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED)' in main
assert "fetch(" not in js and "XMLHttpRequest" not in js, "Pilot adapter must not cause new network downloads"
assert "localStorage" not in js and "indexedDB" not in js, "No offline library storage modifications"
# The pilot native Canvas may finish decoding after the React viewer has
# navigated. Ignore stale ready callbacks; never hide a newer photo.
host = (root / "android/app/src/nativePilot/java/com/havananice/cloud/NativePilotGalleryApplication.kt").read_text()
assert "visibleSelectedUrl = window.selected" in host
assert "JSONObject.quote(window.selected)" in host
assert "JSONObject.quote(previousSelected)" in host
assert 'active = false\n        visibleSelectedUrl = null' in host
assert 'detail.pilot === true' in js
assert "detail.selected !== currentUrl" in js
assert "currentMode !== 'pilot'" in js
assert "currentMode !== 'legacy'" in js
assert "currentMode = pilotReady ? 'pilot' : 'legacy';" in js
# IMG-07/08: native gesture completion can race React carousel navigation,
# back, Details, Delete confirmation, or session changes. Every pilot action
# must carry the selected preview URL, and JS must fail closed on stale state.
assert 'val selected = visibleSelectedUrl' in host
assert '"hn-native-photo-swipe"' in host
assert '"hn-native-photo-tap"' in host
assert '"hn-native-photo-zoom"' in host
assert host.count('JSONObject.quote(selected)') >= 3
assert 'if (direction != 0 && active && selected != null && frameEpoch != null)' in host
assert 'if (active && selected != null && frameEpoch != null)' in host
assert 'val frameEpoch = activeFrameEpoch' in host
assert 'frameEpochValue.toDouble() != frameEpoch.toDouble()' in host
assert 'currentFrameEpoch++' in js
assert 'frameEpoch: currentFrameEpoch' in js
assert 'detail.frameEpoch !== currentFrameEpoch' in js
assert host.count('$frameEpoch}') >= 4  # ready, swipe, tap, zoom include current opening
assert 'function ownsCurrentGesture(detail)' in js
assert "detail.selected !== currentUrl" in js
assert "const match = selectedPhoto();" in js
assert 'const detail = event.detail || {};' in js
assert js.count('!ownsCurrentGesture(') == 3
assert 'function clearPilotZoom()' in js
assert 'pilotAddedZoomClass = true' in js
assert "clearPilotZoom();\n    if (currentUrl)" in js
assert "if (detail.zoomed)" in js
# The original PWA owns pinch/double-tap while a photo is already enlarged.
assert "surface.classList.contains('is-zoomed')" in js
assert "surface.classList.contains('is-tap-animating')" in js

# IMG-05 / IMG-07: draw the authorized CURRENT bitmap before optional
# neighboring decodes; absent neighbors fall back to the original React
# carousel instead of creating empty native pages or extra cloud traffic.
pilot_view = (root / "android/app/src/nativePilot/java/com/havananice/cloud/NativePilotPhotoSwipeView.kt").read_text()
pilot_physics = (root / "android/app/src/nativePilot/java/com/havananice/cloud/NativePilotSwipePhysics.kt").read_text()
assert host.index('engine.requestCachedPreview(window.selected)') < host.index('window.previous?.let { requestNeighbor(it, true) }')
assert 'surface.bindFrames(null, bitmap, null)' in host
assert 'surface.updateNeighborFrames(before, after)' in host
assert 'surface.setExpectedNeighbors(' in host
assert 'totalBudget = 48L * 1024L * 1024L' in host
assert 'missingNeighborFallback(' in pilot_view
assert 'fun missingNeighborFallback(' in pilot_physics
assert 'expectedPrevious && !decodedPrevious' in pilot_physics
assert 'expectedNext && !decodedNext' in pilot_physics
assert "'.photoSurface img.viewerImageDisplay'" in js
assert "globalIndex > 0 ? adjacent(match.index - 1) : null" in js
assert "globalIndex < globalLast ? adjacent(match.index + 1) : null" in js
assert "if (index < 0 || index >= match.slides.length) return undefined;" in js
assert 'gesturePreviousDecoded = previous != null' in pilot_view
assert 'gestureNextDecoded = next != null' in pilot_view
assert 'gesturePreviousDecoded, gestureNextDecoded' in pilot_view
assert 'val ownedByWeb = chromeGesture' in pilot_view
assert 'return forwarded || ownedByWeb' in pilot_view

# IMG-08 lifecycle: Android pause drops decoded private bitmaps, so
# resuming the same React image requires revalidation even without a
# browser visibilitychange event. No PWA source or network API changes.
assert 'hosts[activity]?.resumeVisiblePhoto()' in host
assert 'fun resumeVisiblePhoto()' in host
assert 'sendEvent("hn-native-pilot-resume", "{}")' in host
assert "window.addEventListener('hn-native-pilot-resume'" in js
assert "document.addEventListener('visibilitychange'" in js
assert 'if (!document.hidden) schedule();' in js
# React controls/Android Back must preempt a pending native swipe animation;
# viewport changes cannot keep stale Canvas geometry or private pixels.
assert 'if (event.actionMasked == MotionEvent.ACTION_DOWN) {' in pilot_view
assert 'animator?.cancel()\n                animator = null\n                offsetX = 0f' in pilot_view
assert "window.addEventListener('resize', () => {" in js
assert 'withdraw();\n    schedule();\n  }, {passive:true});' in js

# PR39 phone regression isolation: pilot-only gateway bypasses a synchronous
# 12-second native cold-image read, using the official browser+SW image path.
# Preserve the existing photo hook's verified onPageFinished injection and
# never edit the frozen shared Android client or production web files.
fast_gateway = (root / "android/app/src/nativePilot/java/com/havananice/cloud/NativePilotFastMediaGateway.kt").read_text()
assert 'NativePilotFastMediaGateway.install(activity)' in host
assert 'previous !is NativeGalleryWebViewClient' in fast_gateway
assert 'if (isMediaRequest(request)) null' in fast_gateway
assert 'previous.onPageFinished(view, url)' in fast_gateway
assert 'ServiceWorkerController.getInstance().setServiceWorkerClient(' in fast_gateway
assert 'WebResourceResponse? = null' in fast_gateway
assert 'BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED' in fast_gateway
assert 'if (request == null || request.isForMainFrame || request.method != "GET")' in fast_gateway
assert 'import okhttp3' not in fast_gateway and 'OkHttpClient(' not in fast_gateway
assert 'base64' not in fast_gateway

assert "if (surface && (surface.classList.contains" in js




print("PASS: React, viewer controls and CSS byte-identical to stable main.")
print("Only independent nativePilot assets may attach Android touch behavior.")
