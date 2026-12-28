import { readAppImplementation } from './helpers/app-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AUTO_OFFLINE_SYNC_MIN_INTERVAL_MS,
  canStartAutomaticOfflineSync,
} from '../src/offline-sync-coordination-test-build.mjs';

// Strictly synthetic: no real photos, Cache Storage, Google accounts, network,
// active timers, file mutation or Cloudflare operations.
const baseline = Object.freeze({
  authenticated: true, offlineMode: false,
  enabled: true, autoWifi: true, confirmedWifi: true, visible: true,
  offlineSyncBusy: false, driveSyncBusy: false,
  uploadBusy: false, analysisBusy: false,
  now: 1800_000, lastAttemptAt: 0,
});
const testCases = [
  ['idle online Wi-Fi starts', {}, true],
  ['still running offline prep', {offlineSyncBusy:true}, false],
  ['Google Drive reconciliation running', {driveSyncBusy:true}, false],
  ['web/native upload running', {uploadBusy:true}, false],
  ['visual AI running', {analysisBusy:true}, false],
  ['app in background', {visible:false}, false],
  ['no confirmed wifi', {confirmedWifi:false}, false],
  ['offline snapshot in use', {offlineMode:true}, false],
  ['signed out', {authenticated:false}, false],
  ['offline opt-in disabled', {enabled:false}, false],
  ['automatic wifi disabled', {autoWifi:false}, false],
  ['just completed auto attempt', {lastAttemptAt:baseline.now-3000}, false],
  ['cooldown not elapsed', {lastAttemptAt:baseline.now-AUTO_OFFLINE_SYNC_MIN_INTERVAL_MS+1}, false],
  ['cooldown exactly elapsed', {lastAttemptAt:baseline.now-AUTO_OFFLINE_SYNC_MIN_INTERVAL_MS}, true],
  ['invalid clock', {now:NaN}, false],
  ['clock moved backwards', {lastAttemptAt:baseline.now+100}, false],
  ['negative timestamp', {lastAttemptAt:-1}, false],
];
for (const [label, override, expected] of testCases) {
  assert.equal(canStartAutomaticOfflineSync({...baseline,...override}),expected,label);
}

// Important retry invariant: deferral must NOT consume cooldown.
const prior=baseline.lastAttemptAt;
assert.equal(canStartAutomaticOfflineSync({...baseline,driveSyncBusy:true}),false);
assert.equal(canStartAutomaticOfflineSync({...baseline,driveSyncBusy:false,lastAttemptAt:prior}),true);

const source=readAppImplementation();
const drive=readFileSync('src/features/drive/runDriveSync.ts','utf8');
assert(source.includes('runDriveSync(accountIds, automatic, {'), 'App retains one Drive coordinator call');
assert(drive.includes('export async function runDriveSync('), 'one Drive feature owns the full sync loop');
assert(drive.includes('automatic && (semanticIndexingRef.current || aiPanelOpenRef.current || offlineSyncActiveRef.current)'),
  'automatic Drive must not begin during active offline photo preparation');
assert(drive.includes('if (!automatic)'),
  'manual Drive synchronization must preserve its original path');
const autoDrive=source.slice(source.indexOf('const runForegroundSync = () => {'),source.indexOf('const initial = window.setTimeout(runForegroundSync,'));
assert(autoDrive.includes('offlineSyncActiveRef.current'), 'foreground Drive scheduler must respect photo downloads');
const offline=readFileSync('src/features/offline/runPhotoSync.ts','utf8');
assert(source.includes('runPhotoSync(automatic, {'), 'App keeps one Offline sync call');
assert(offline.includes('export async function runPhotoSync('), 'Offline owns guarded coordination');
assert(offline.includes('driveSyncInFlightRef.current || driveSyncing || aiScanning || duplicateBusy'),
  'automatic offline synchronization must respect Drive/AI state');
assert(offline.includes('const liveItems = await loadPrivateData();'),
  'authenticated catalogue check must remain');
assert(offline.includes('if (automatic && driveSyncInFlightRef.current) return;'),
  're-check an ongoing Drive scan after awaited catalog read');
assert(offline.includes('const result = await runOfflinePhotoSync(liveItems, setOfflineSyncDetail, controller.signal, verifiedPreflight,'),
  'the single existing copy motor still downloads missing/new/modified photos');
const effect=source.slice(source.indexOf('const attempt = () => {\n      // A busy phone'),source.indexOf('const start = window.setTimeout(attempt, 20_000);'));
assert(effect.includes('if (!canStartAutomaticOfflineSync({'));
assert(effect.indexOf('offlineAutoLastRef.current = now;')>effect.indexOf('if (!canStartAutomaticOfflineSync({'),
  'cooldown must not be consumed by deferred work');
assert(effect.includes('if (browserWifi) queueOfflinePhotoSync(true);'), 'browser Wi-Fi keeps original photo path');
assert(effect.includes('else if (nativeWifi) queueOfflinePhotoSync(true,true);'), 'native-only Wi-Fi cannot start photo preparation');
assert(effect.includes('confirmedWifi: browserWifi || nativeWifi,'));
assert(effect.indexOf('else if (nativeWifi)')>effect.indexOf('offlineAutoLastRef.current = now;'),'video-only attempt obeys same cooldown and mutual exclusion');
const offlineView=readFileSync('src/features/offline/OfflineProfileSection.tsx','utf8');
const overview=readFileSync('src/app/ProfileOverview.tsx','utf8');
assert(source.includes('onSync: () => queueOfflinePhotoSync()') && overview.includes('<OfflineProfileSection {...offline} />') && offlineView.includes('onClick={onSync}'),
  'manual user initiated offline sync stays wired from the single Offline view to App');
const unchanged=readFileSync('src/features/offline/engine.ts','utf8');
assert(unchanged.includes('export async function runOfflinePhotoSync('));
const guard=readFileSync('src/features/offline/coordination.ts','utf8');
assert(!/fetch\s*\(|caches\.delete|cache\.put|indexedDB|googleStore|ctx\.storage/.test(guard),
  'coordination is pure and has no remote/local destructive I/O');
console.log('PASS Local First 05.2: 17 synthetic conditions, drive/offline mutual exclusion, retry cooldown, manual sync unchanged.');

 // E3: stop a superseded catalog before the writer, and hold ownership until
 // the final physical inventory has completed or failed.
 const preflightEnd=offline.indexOf('if (!isCurrentSyncCatalog()) {');
 assert.ok(preflightEnd>offline.indexOf('verifiedPreflight = {settings, inventory}'));
 assert.ok(preflightEnd<offline.indexOf('const result = await runOfflinePhotoSync('));
 assert.match(offline,/const isCurrentSyncCatalog = \(\) =>\s*!controller.signal.aborted && privateDataReadVersionRef.current === syncCatalogVersion/);
 const finish=offline.slice(offline.lastIndexOf('// Retain ownership until the final physical inventory'));
 assert.match(finish,/try \{\s*await refreshOfflineOverview\(catalogForSync, true\);\s*\} finally \{\s*offlineAbortRef.current = null;\s*offlineSyncActiveRef.current = false;\s*setOfflineSyncDetail\(null\);/);
 // Execute the real finalization fragment with a deferred and failing inventory.
 const block=finish.slice(finish.indexOf('try {'),finish.lastIndexOf('    }'));
 const execute=new Function('refreshOfflineOverview','catalogForSync','offlineAbortRef','offlineSyncActiveRef','setOfflineSyncDetail','controller','failureNote','setOfflineNote','return (async()=>{'+block+'})();');
 for(const fail of [false,true]){
   const active={current:true},abort={current:{}},events=[];let release;
   const promise=execute(()=>new Promise((ok,bad)=>{release=()=>fail?bad(Error('inventory')):ok();}),[],abort,active,value=>events.push(value),new AbortController(),null,()=>assert.fail('No terminal note without a sync failure or pause'));
   const result=promise.then(()=>false,()=>true);
   assert.equal(active.current,true);assert.notEqual(abort.current,null);assert.deepEqual(events,[]);
   release();assert.equal(await result,fail);
   assert.equal(active.current,false);assert.equal(abort.current,null);assert.deepEqual(events,[null]);
 }
