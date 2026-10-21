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


print("PASS: React, viewer controls and CSS byte-identical to stable main.")
print("Only independent nativePilot assets may attach Android touch behavior.")
