import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root='android/app/src/main/java/com/havananice/cloud/';
const read=p=>readFileSync(new URL('../'+root+p,import.meta.url),'utf8');
test('offline query extraction retains exact identity and read-only owner delegation',()=>{
 const inv=read('offline/NativeOriginalInventory.kt'),q=read('offline/NativeOriginalQueries.kt');
 assert.match(inv,/queries.policy\(db, kind\)/);
 assert.match(inv,/queries.receipt\(db, media\)/);
 assert.match(q,/id=\? AND kind=\? AND account_id=\? AND media_key=\? AND remote_id=\? AND revision=\?/);
 assert.match(q,/primaryMime==media.mime && primaryBytes==media.bytes && primarySha==media.sourceSha/);
 assert.match(q,/NativeOriginalPolicy.validQuota\(bytes\) && NativeOriginalPolicy.validHours\(hours\)/);
 assert.doesNotMatch(q,/SQLiteOpenHelper|db\.delete\(|db\.update\(|db\.insert|beginTransaction|CookieManager/);
});
test('poster decode remains asynchronous with active item and first-frame guard',()=>{
 const a=read('video/NativeVideoActivity.kt'),p=read('video/NativeVideoPoster.kt');
 assert.match(a,/Thread \{[\s\S]*?NativeVideoPoster.read\(url, mediaCookie\)[\s\S]*?runOnUiThread/);
 assert.match(a,/!isFinishing && !firstFrameRendered && activeKey == expectedKey/);
 assert.match(p,/connectTimeout = 10_000/);
 assert.match(p,/readTimeout = 15_000/);
 assert.match(p,/if \(mediaCookie.isNotBlank\(\)\) setRequestProperty\("Cookie", mediaCookie\)/);
 assert.match(p,/connection.inputStream.use \{ BitmapFactory.decodeStream\(it\) \}/);
 assert.doesNotMatch(p,/ExoPlayer|setImageBitmap|CookieManager/);
});
test('audio chooser keeps MIME, origin, capture and mode restrictions',()=>{
 const a=read('app/MainActivity.kt'),p=read('app/NativeAudioChooserPolicy.kt');
 assert.match(a,/if \(!NativeAudioChooserPolicy.accepts\(webView.url, fileChooserParams\)\) return false/);
 assert.match(p,/fileChooserParams.mode != WebChromeClient.FileChooserParams.MODE_OPEN/);
 assert.match(p,/fileChooserParams.isCaptureEnabled/);
 assert.match(p,/currentUrl.scheme != "https" \|\| currentUrl.host != trustedHost/);
 assert.match(p,/"audio\/mpeg"/);
 assert.match(p,/"audio\/mp4"/);
 assert.doesNotMatch(p,/launch\(|onReceiveValue|addJavascriptInterface/);
});
