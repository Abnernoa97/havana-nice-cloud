"""Build a disposable, disconnected APK. Never patch the checked-out source."""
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
