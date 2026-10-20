#!/usr/bin/env python3
"""Offline-only checks for the isolated Native Gallery 01 UI contract.

These assertions are deliberately conservative: they verify the production
CSS tokens haven't silently drifted and the lab cannot replace the official
Android package. They do NOT prove screenshot pixel equivalence or runtime FPS.
"""
from pathlib import Path

root = Path(__file__).resolve().parents[1]
lab = root / "native-gallery-lab"
css = (root / "src/style.css").read_text(encoding="utf-8")
manifest = (lab / "app/src/main/AndroidManifest.xml").read_text(encoding="utf-8")
gradle = (lab / "app/build.gradle.kts").read_text(encoding="utf-8")
app = (lab / "app/src/main/java/com/havananice/cloud/nativegallerylab/NativeGallery.kt").read_text(encoding="utf-8")
activity = (lab / "app/src/main/java/com/havananice/cloud/nativegallerylab/MainActivity.kt").read_text(encoding="utf-8")
fixture = (lab / "app/src/main/java/com/havananice/cloud/nativegallerylab/DemoCatalog.kt").read_text(encoding="utf-8")

expected_css = [
    "--galaxy-bg: #f7f8fa",
    "--galaxy-blue: #145f9b",
    "--galaxy-blue-strong: #0f5b96",
    "--galaxy-muted: #8b929a",
    ".galleryAlbumsRoot .contentCollection.view-medium",
    ".galleryInsideAlbum .contentCollection.hasAlbums.view-medium",
    ".bottomDock",
    ".albumCover-4",
    ".galleryTitleRow",
]
for value in expected_css:
    assert value in css, f"Original CSS no longer matches Native Gallery reference: {value}"

for color in ("0xFFF7F8FA", "0xFF145F9B", "0xFF0F5B96", "0xFF8B929A", "0xFFF1EADF", "0xFF26211D"):
    assert color in app, f"Native screenshot contract missing original color: {color}"

assert 'applicationId = "com.havananice.cloud.nativegallerylab"' in gradle
assert 'namespace = "com.havananice.cloud.nativegallerylab"' in gradle
assert 'applicationId = "com.havananice.cloud"' not in gradle
assert 'uses-permission' not in manifest, "Lab must have NO Android permissions"
assert 'android:allowBackup="false"' in manifest
assert "LazyVerticalGrid(" in app and "GridCells.Fixed(columnCount)" in app
assert "AlbumCover(" in app and "MockImage(" in app
assert 'setContent { NativeGalleryLab() }' in activity
assert "DemoCatalog" in fixture and "DemoCatalog" in app

# No production network, authentication, storage, upload or WebView bridges.
for unsafe in (
    "WebView(", "CookieManager", "WorkManager.getInstance(", "androidx.work.", "MediaStore",
    "https://havana-nice-cloud.", "/api/bootstrap", "Firebase", "GoogleDrive",
    "java.net.", "OkHttpClient", "UploadWorker", "FileOutputStream",
):
    assert unsafe not in (activity + app + fixture), f"Unsafe external integration in lab: {unsafe}"

print("PASS: isolated application ID, no permissions, Compose gallery and original CSS design tokens.")
print("NOTE: pixel-level screenshot comparison and device performance remain unverified.")
