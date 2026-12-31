import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/app/coordination/useInitialCatalogSession.ts',import.meta.url),'utf8');
test('already admitted native view survives web transport failure without rereading catalog',()=>{
 const begin=source.indexOf('} catch {\n        setAwaitingOnlineSession(false);');
 const failure=source.slice(begin);
 assert.ok(begin>=0);
 assert.ok(failure.indexOf('retainAdmittedNativeView()')<failure.indexOf('await loadOfflineCatalog'));
 assert.match(source,/sessionRefused=nativeCredentialSupported&&!localFirst/);
 assert.match(source,/if\(!localFirst\|\|!liveCatalogRef.current\)return false/);
});
test('explicit device credential rejection still revokes native access',()=>{
 assert.match(source,/trustedResponse.status===401\|\|trustedResponse.status===403[\s\S]*sessionRefused=true;[\s\S]*revokeDeviceCredential/);
 assert.match(source,/if\(sessionRefused\)[\s\S]*revokeNativeOfflineAccess/);
});
