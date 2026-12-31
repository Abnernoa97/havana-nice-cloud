import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const source=readFileSync(new URL('../src/features/viewer/native-viewer-source-policy.ts',import.meta.url),'utf8');
const policy=new Function(stripTypeScriptTypes(source).replace('export function','function')+'\nreturn nativeViewerSourcePolicy;')();
const online={installedNative:true,localFirst:true,online:true,offline:false,sessionConfirmed:true};
test('both local reads must settle before an online fallback',()=>{
 for(const [preview,thumbnail] of [[undefined,undefined],[null,undefined],[undefined,null]]){
  assert.equal(policy({...online,preview,thumbnail}).allowAutomaticRemote,false);
 }
 assert.equal(policy({...online,preview:null,thumbnail:null}).allowAutomaticRemote,true);
});
test('native preview or thumbnail hit prevents automatic remote, even online',()=>{
 for(const [preview,thumbnail] of [['blob:preview',undefined],[undefined,'blob:thumb'],[null,'blob:thumb'],['blob:preview','blob:thumb']]){
  const p=policy({...online,preview,thumbnail});
  assert.equal(p.allowAutomaticRemote,false);
  assert.equal(p.source,preview||thumbnail);
 }
 assert.equal(policy({...online,preview:'blob:preview',thumbnail:null}).allowExplicitOriginal,true);
});
test('missing connection or server session cannot start a remote local-photo fallback',()=>{
 for(const input of [{...online,online:false},{...online,offline:true,sessionConfirmed:false},{...online,sessionConfirmed:false}]){
  const p=policy({...input,preview:null,thumbnail:null});
  assert.equal(p.allowAutomaticRemote,false);
  assert.equal(p.allowExplicitOriginal,false);
 }
});
test('PWA retains its existing remote policy',()=>{
 assert.equal(policy({...online,installedNative:false,online:false}).allowAutomaticRemote,true);
});
test('original viewer does not race its native receipts against Drime network layers',()=>{
 const view=readFileSync(new URL('../src/features/viewer/ViewerPhotoSurface.tsx',import.meta.url),'utf8');
 assert.match(view,/const deadline=!nativeLocalFirst/);
 assert.match(view,/const directPrimary=nativeRemoteAllowed/);
 assert.match(view,/nativeRemoteAllowed && isDrime && prepareLocal/);
 assert.match(view,/const candidatePreviewSrc=nativeLocalFirst[\s\S]*localPolicy.source/);
 assert.match(view,/const earlyThumbnail=nativeLocalFirst\?readThumbnail\(\):null/);
});
