"""Prepare the disconnected ORIGINAL UI APK only in a disposable archive."""
import base64
import pathlib
import shutil
import sys

root = pathlib.Path(sys.argv[1]).resolve()
assert root.name == "original-cloud-lab" and not (root / ".git").exists()
base = root / "android/app/src/main"
cloud = base / "java/com/havananice/cloud"

def replace(file, old, new):
    content = file.read_text()
    assert content.count(old) == 1, f"unexpected source {file}: {old}"
    file.write_text(content.replace(old, new))

replace(root / "android/app/build.gradle", "applicationId 'com.havananice.cloud'", "applicationId 'com.havananice.cloud.snlab'")
replace(cloud / "app/AppConfig.kt", "https://havana-nice-cloud.soloaplicaciones97.workers.dev", "https://native-photo-lab.invalid")
replace(cloud / "photos/NativePhotoQueueController.kt", "const val ENABLED = false", "const val ENABLED = true")
manifest = base / "AndroidManifest.xml"
replace(manifest, '<uses-permission android:name="android.permission.INTERNET" />',
        '<uses-permission android:name="android.permission.INTERNET" tools:node="remove" />')
replace(manifest, '<application\n', '<instrumentation android:name="com.havananice.cloud.OriginalCloudLabInstrumentation"\n'
        '        android:targetPackage="com.havananice.cloud.snlab" />\n\n    <application\n')
replace(manifest, 'android:label="HAVANA NICE CLOUD"', 'android:label="HAVANA CLOUD LAB ONLY"')
shutil.copyfile(root / "tests/fixtures/native-photo-lab/NativePhotoLabNetwork.kt", cloud / "offline/NativeOfflineNetwork.kt")
shutil.copyfile(root / "tests/fixtures/original-cloud-lab/OriginalCloudLabInstrumentation.kt", cloud / "app/OriginalCloudLabInstrumentation.kt")
assets = base / "assets"
assets.mkdir(exist_ok=True)
(assets / "sn10-local-video.webm").write_bytes(base64.b64decode(
    (root / "tests/fixtures/original-cloud-lab/silent-video.webm.b64").read_text()))
(assets / "sn10-local-audio.m4a").write_bytes(base64.b64decode(
    (root / "tests/fixtures/native-photo-lab/silent-audio.m4a.b64").read_text()))
# Only the disposable lab receives a controllable input to the actual gallery
# component. This never ships, changes storage, or replaces its renderer.
replace(root / "src/features/gallery/GalleryThumbnail.tsx",
        "  const fileSessionConfirmed = useContext(GalleryFileSession);",
        """  const realFileSessionConfirmed = useContext(GalleryFileSession);
  const [labPhase,setLabPhase]=useState('');
  useEffect(()=>{
    const handle=(event:Event)=>setLabPhase((event as CustomEvent<string>).detail);
    window.addEventListener('hn-lab-gallery-phase',handle);
    return()=>window.removeEventListener('hn-lab-gallery-phase',handle);
  },[]);
  const fileSessionConfirmed = labPhase ? labPhase==='confirmed'||labPhase==='online' : realFileSessionConfirmed;
  if(labPhase==='online'){localMode='online';authenticatedItem=sourceItem;}
  else if(labPhase==='pending'){localMode='pending';authenticatedItem=undefined;}
  else if(labPhase){localMode='offline';authenticatedItem=undefined;}""")
# No replacement HTML, renderer, catalog bridge or gallery.
print("ORIGINAL_CLOUD_LAB: reserved origin, no INTERNET, no production signer, actual bundled frontend")
