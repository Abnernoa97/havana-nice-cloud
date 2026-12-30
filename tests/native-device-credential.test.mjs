import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const js=stripTypeScriptTypes(read('src/features/offline/native-device-credential.ts').replace(/^import .*$/gm,''),{mode:'strip'}).replaceAll('export async function','async function').replaceAll('export const','const');
const lab=(send,storage)=>new Function('nativeCredentialMessage','window',js+';return {readDeviceCredential,saveDeviceCredential,revokeDeviceCredential,migrateDeviceCredential,credentialGeneration}')(send,{localStorage:storage});
test('native credential or revocation tombstone never reads legacy storage',async()=>{
 for(const credential of ['native-test',null]){
  const p=lab(async()=>({initialized:true,credential}),{getItem:()=>assert.fail('legacy access')});
  assert.equal(await p.readDeviceCredential(),credential);
 }
});
test('only absent native record permits legacy candidate; no fallback on failures',async()=>{
 const p=lab(async()=>({initialized:false}),{getItem:()=> 'legacy-test'});
 assert.equal(await p.readDeviceCredential(),'legacy-test');
 for(const reply of [{},{initialized:true}]){
  await assert.rejects(lab(async()=>reply,{getItem:()=>assert.fail('legacy access')}).readDeviceCredential());
 }
});
test('migration and revocation remove legacy only after acknowledged native operation',async()=>{
 const log=[];
 const p=lab(async(op,token)=>{log.push([op,token]);return {initialized:false}},{
  getItem:()=> 'legacy-test',removeItem:()=>log.push('remove')});
 await p.migrateDeviceCredential();await p.revokeDeviceCredential();
 assert.deepEqual(log,[['credential-read',undefined],['credential-write','legacy-test'],'remove',['credential-revoke',undefined],'remove']);
 const noAck=lab(async()=>{throw Error('no ACK')},{removeItem:()=>assert.fail('remove without ACK')});
 await assert.rejects(noAck.saveDeviceCredential('legacy-test'));await assert.rejects(noAck.revokeDeviceCredential());
});
test('credential bridge restricted to trusted main frame, encrypted native store and logout revokes before remote request',()=>{
 const native=read('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoMessages.kt');
 const store=read('android/app/src/main/java/com/havananice/cloud/security/NativeDeviceCredential.kt');
 assert.ok(native.indexOf('!isMainFrame')<native.indexOf('"credential-read"'));
 assert.match(store,/AndroidKeyStore/);assert.match(store,/AES\/GCM\/NoPadding/);assert.match(store,/\.putString\("credential", ""\)\.commit\(\)/);
 const app=read('src/app/App.tsx');const logout=app.slice(app.indexOf('async function logout()'));
 assert.ok(logout.indexOf('revokeDeviceCredential()')<logout.indexOf("fetch('/api/auth/logout'"));
 const startup=read('src/app/coordination/useInitialCatalogSession.ts');
 assert.match(startup,/if\(sessionRefused\)throw Error\('session_refused'\)/);
});

test('late server credential rotation cannot overwrite explicit logout',async()=>{
 const calls=[];const p=lab(async(op)=>{calls.push(op);return {}},{removeItem:()=>{}});
 const ticket=p.credentialGeneration();
 await p.revokeDeviceCredential();
 await assert.rejects(p.saveDeviceCredential('late-token',ticket),/stale/);
 assert.deepEqual(calls,['credential-revoke']);
});
