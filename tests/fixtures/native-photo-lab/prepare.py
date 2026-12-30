"""Build a disposable, disconnected APK. Never patch the checked-out source."""
import base64
import pathlib
import shutil
import sys

root = pathlib.Path(sys.argv[1]).resolve()
assert root.name == "native-photo-lab" and not (root / ".git").exists(), "lab archive only"
base = root / "android/app/src/main"
cloud = base / "java/com/havananice/cloud"

def replace(file, old, new):
    content = file.read_text()
    assert content.count(old) == 1, f"unexpected source: {file}"
    file.write_text(content.replace(old, new))

replace(root / "android/app/build.gradle", "applicationId 'com.havananice.cloud'", "applicationId 'com.havananice.cloud.snlab'")
replace(cloud / "app/AppConfig.kt", 'https://havana-nice-cloud.soloaplicaciones97.workers.dev', 'https://native-photo-lab.invalid')
replace(cloud / "photos/NativePhotoQueueController.kt", 'const val ENABLED = false', 'const val ENABLED = true')
# Test-only WebView document intercepted inside the disconnected APK. Keep
# the real MainActivity trust/navigation checks and NativePhotoMessages.
replace(cloud / "app/MainActivity.kt",
        "            webViewClient = object : WebViewClient() {",
        """            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): android.webkit.WebResourceResponse {
                    val url=request.url.toString()
                    if(request.isForMainFrame && (url==AppConfig.BASE_URL || url==AppConfig.BASE_URL+"/")) {
                        return android.webkit.WebResourceResponse("text/html","UTF-8",assets.open("sn05-read-bench.html")).apply {
                            responseHeaders=mapOf("Cache-Control" to "no-store")
                        }
                    }
                    return android.webkit.WebResourceResponse("text/plain","UTF-8",404,"Not Found",emptyMap(),
                        java.io.ByteArrayInputStream(ByteArray(0)))
                }""")
assets = base / "assets"
assets.mkdir(exist_ok=True)
shutil.copyfile(root / "tests/fixtures/native-photo-lab/thumbnail-read-bench.html", assets / "sn05-read-bench.html")
# Generated silent 96x64 H.264 test pattern, no sourced media or audio.
(assets / "sn06d-silent.mp4").write_bytes(base64.b64decode(
    (root / "tests/fixtures/native-photo-lab/silent-video.mp4.b64").read_text()))
# Generated AAC silence in the supported .m4a container for receipt testing.
(assets / "sn06d-silent.m4a").write_bytes(base64.b64decode(
    (root / "tests/fixtures/native-photo-lab/silent-audio.m4a.b64").read_text()))

# Synthetic 720p SDR color pattern, no audio, source copied byte for byte.
(assets / "sn06d-hd.mp4").write_bytes(base64.b64decode(
    (root / "tests/fixtures/native-photo-lab/hd-video.mp4.b64").read_text()))

manifest = base / "AndroidManifest.xml"
replace(manifest, '<uses-permission android:name="android.permission.INTERNET" />',
        '<uses-permission android:name="android.permission.INTERNET" tools:node="remove" />')
replace(manifest, '<application\n', '<instrumentation android:name="com.havananice.cloud.NativePhotoLabInstrumentation"\n'
        '        android:targetPackage="com.havananice.cloud.snlab" />\n\n    <application\n')
replace(manifest, 'android:label="HAVANA NICE CLOUD"', 'android:label="HAVANA CLOUD LAB ONLY"')
shutil.copyfile(root / "tests/fixtures/native-photo-lab/NativePhotoLabInstrumentation.kt",
                cloud / "photos/NativePhotoLabInstrumentation.kt")
# Keep the original network source in Git. Only this no-INTERNET disposable
# APK gets the deterministic, socket-free response adapter.
shutil.copyfile(root / "tests/fixtures/native-photo-lab/NativePhotoLabNetwork.kt",
                cloud / "offline/NativeOfflineNetwork.kt")
print("SN_LAB_PREPARED: isolated package, reserved .invalid host, no INTERNET, synthetic response adapter, production signing key unused")
