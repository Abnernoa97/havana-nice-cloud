import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root='android/app/src/main/java/com/havananice/cloud/';
const read=p=>readFileSync(new URL('../'+root+p,import.meta.url),'utf8');
test('renderer recovery is bounded and never clears persistent storage',()=>{
 const activity=read('app/MainActivity.kt');
 assert.match(activity,/override fun onRenderProcessGone/);
 assert.match(activity,/now - lastRendererRecovery >= 60_000L/);
 assert.match(activity,/view\.destroy\(\)/);
 assert.match(activity,/Reabrir HAVANA CLOUD/);
 assert.match(activity,/documentPickers.save\(outState\)/);
 assert.match(read('app/NativeDocumentPickers.kt'),/outState\.putString\("galleryFolderKey", pendingFolderKey\)/);
 assert.match(activity,/NativeWebViewSettings\.configure\(this\)/);
 assert.match(read('app/NativeWebViewSettings.kt'),/settings\.allowFileAccess = false/);
 assert.doesNotMatch(activity,/clearCache\(|clearHistory\(|removeAllCookies|deleteAllData|clearApplicationUserData/);
});
test('privileged bridges check the top-level origin and use bounded native media routes',()=>{
 const activity=read('app/MainActivity.kt'),policy=read('security/NativeUrlPolicy.kt');
 assert.match(activity,/trustedPage = NativeUrlPolicy\.isCloudOrigin/);
 assert.match(activity,/NativeUrlPolicy\.isGoogleAuthorization/);
 assert.match(activity,/!isTrustedNativePage\(\) \|\| !NativeUrlPolicy\.isValidVideoPlaylist/);
 assert.match(policy,/uri\.rawUserInfo == null/);
 assert.match(read('bridges/NativeDownloadBridge.kt'),/NativeUrlPolicy\.mediaUrl\(rawUrl, allowAudio = true, downloadOnly = true\)/);
 assert.match(read('bridges/NativeUploadBridge.kt'),/if \(activity\.isTrustedNativePage\(\)\) UploadStore\.status/);
 assert.match(read('bridges/NativeDiagnosticsBridge.kt'),/if \(!context\.isTrustedNativePage\(\)\) return false/);
});


test('WebView configuration keeps cache and security rules without owning navigation',()=>{
 const settings=read('app/NativeWebViewSettings.kt');
 assert.match(settings,/settings\.cacheMode = WebSettings.LOAD_DEFAULT/);
 assert.match(settings,/settings\.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW/);
 assert.match(settings,/settings\.allowFileAccess = false/);
 assert.match(settings,/settings\.domStorageEnabled = true/);
 assert.doesNotMatch(settings,/loadUrl\(|clearCache\(|addJavascriptInterface|CookieManager/);
});
