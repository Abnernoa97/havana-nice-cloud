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
 assert.match(read('bridges/NativeDiagnosticsBridge.kt'),/val generation = context.trustedNativePageGeneration\(\) \?: return false/);
});


test('WebView configuration keeps cache and security rules without owning navigation',()=>{
 const settings=read('app/NativeWebViewSettings.kt');
 assert.match(settings,/settings\.cacheMode = WebSettings.LOAD_DEFAULT/);
 assert.match(settings,/settings\.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW/);
 assert.match(settings,/settings\.allowFileAccess = false/);
 assert.match(settings,/settings\.domStorageEnabled = true/);
 assert.doesNotMatch(settings,/loadUrl\(|clearCache\(|addJavascriptInterface|CookieManager/);
});


test('legacy audio chooser and authenticated poster use canonical origin and poster never follows redirects',()=>{
 const p=read('video/NativeVideoPoster.kt'),a=read('app/NativeAudioChooserPolicy.kt');
 assert.match(a,/!NativeUrlPolicy\.isCloudOrigin\(pageUrl\.orEmpty\(\)\)/);
 assert.match(p,/NativeUrlPolicy\.mediaUrl\(url, thumbnail = true\) \?: return null/);
 assert.ok(p.indexOf('NativeUrlPolicy.mediaUrl')<p.indexOf('URL(safeUrl).openConnection()'));
 assert.match(p,/instanceFollowRedirects = false/);
 assert.ok(p.indexOf('instanceFollowRedirects = false')<p.indexOf('setRequestProperty("Cookie"'));
 assert.match(p,/if \(connection.responseCode !in 200\.\.299\) null/);
 assert.match(p,/finally \{\s+connection.disconnect\(\)/);
 assert.match(p,/connectTimeout = 10_000/);
 assert.match(p,/readTimeout = 15_000/);
});


test('legacy queued native actions cannot cross a WebView navigation or renderer replacement',()=>{
 const a=read('app/MainActivity.kt'),u=read('bridges/NativeUploadBridge.kt'),m=read('bridges/NativeMediaBridge.kt');
 assert.match(a,/@Volatile private var nativePageGeneration = 0L/);
 assert.match(a,/val generation = nativePageGeneration\s+if \(!isTrustedNativePage\(\)\) return\s+runOnUiThread \{\s+if \(isTrustedNativePage\(\) && nativePageGeneration == generation\) action\(\)/);
 assert.match(a,/private fun invalidateNativePage\(\) \{\s+trustedPage = false\s+nativePageGeneration\+\+/);
 assert.match(a,/private fun createCloudWebView\(\) \{\s+invalidateNativePage\(\)/);
 assert.match(a,/if \(NativeUrlPolicy.isGoogleAuthorization\(url\)\) \{\s+invalidateNativePage\(\)/);
 assert.match(a,/if \(view === webView\) \{\s+invalidateNativePage\(\)\s+photoMessages\?\.invalidatePage\(\)/);
 assert.match(a,/private fun disposeWebView\(view: WebView\) \{\s+invalidateNativePage\(\)/);
 assert.equal((u.match(/activity.runForTrustedNativePage \{/g)||[]).length,4);
 assert.equal((m.match(/activity.runForTrustedNativePage \{/g)||[]).length,1);
 assert.doesNotMatch(u+m,/activity.runOnUiThread/);
 assert.match(a,/if \(!isTrustedNativePage\(\) \|\| !NativeUrlPolicy.isValidVideoPlaylist\(payload\)\) return/);
});


test('synchronous download and diagnostics bridges revalidate the same trusted navigation generation',()=>{
 const a=read('app/MainActivity.kt'),d=read('bridges/NativeDownloadBridge.kt'),v=read('bridges/NativeDiagnosticsBridge.kt');
 assert.match(a,/internal fun trustedNativePageGeneration\(\): Long\? \{\s+val generation = nativePageGeneration\s+return generation.takeIf \{ isCurrentNativePage\(it\) \}/);
 assert.match(a,/internal fun isCurrentNativePage\(generation: Long\): Boolean =\s+isTrustedNativePage\(\) && nativePageGeneration == generation/);
 assert.match(d,/val generation = context.trustedNativePageGeneration\(\) \?: return 0/);
 assert.match(d,/for \(index in 0 until items.length\(\)\) \{\s+if \(!context.isCurrentNativePage\(generation\)\) break/);
 assert.match(d,/if \(!context.isCurrentNativePage\(generation\)\) break\s+runCatching \{\s+manager.enqueue\(request\)/);
 assert.match(d,/return queued/);
 assert.match(v,/fun getReport\(\): String \{\s+val generation = context.trustedNativePageGeneration\(\) \?: return ""/);
 assert.match(v,/return report.takeIf \{ context.isCurrentNativePage\(generation\) \}.orEmpty\(\)/);
 assert.match(v,/if \(context.isCurrentNativePage\(generation\)\) VideoDiagnostics.clearReport\(context\)/);
 assert.match(v,/if \(!context.isCurrentNativePage\(generation\)\) return false\s+clipboard.setPrimaryClip/);
 assert.doesNotMatch(d+v,/runOnUiThread|CountDownLatch|\.await\(/);
});
