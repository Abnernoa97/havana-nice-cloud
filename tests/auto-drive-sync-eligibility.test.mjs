import { readWorkerImplementation } from './helpers/worker-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { stripTypeScriptTypes } from 'node:module';

// Node 22 can strip TypeScript types directly. Avoid relying on a third-party
// compiler module whose enum exports vary across package versions.
const file = readFileSync(new URL('../src/features/drive/schedule.ts', import.meta.url), 'utf8');
const compiled = stripTypeScriptTypes(file, { mode: 'strip' });
const { driveBaselineScope, ensureDriveBaseline, dueAutoDriveAccounts, isRecentDriveFullSync, AUTO_DRIVE_FULL_SYNC_COOLDOWN_MS, AUTO_DRIVE_INTERACTION_IDLE_MS } =
  await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));

const H = 60 * 60_000;
const now = Date.parse('2026-10-13T04:00:00.000Z');
const account = (id, hoursAgo) => ({
  id, fullDriveAccess: true, lastSyncAt: new Date(now - hoursAgo * H).toISOString(),
});

test('recent gallery interaction prevents an automatic full Drive scan', () => {
  assert.deepEqual(dueAutoDriveAccounts([account('a', 9)], now, 0, now - 10_000), []);
  assert.equal(AUTO_DRIVE_INTERACTION_IDLE_MS, 2 * 60_000);
});

test('idle eligible stale account is allowed to sync', () => {
  assert.deepEqual(dueAutoDriveAccounts([account('a', 9)], now, 0, now - 3 * 60_000), ['a']);
});

test('a recent server sync on another device avoids duplicate scans', () => {
  assert.deepEqual(dueAutoDriveAccounts([account('a', 1)], now, 0, now - 4 * 60_000), []);
  assert.equal(AUTO_DRIVE_FULL_SYNC_COOLDOWN_MS, 4 * H);
});

test('only stale authorized accounts are scanned', () => {
  const recent = account('recent', 1);
  const stale = account('stale', 5);
  const unauthorized = { ...account('unlinked', 7), fullDriveAccess: false };
  assert.deepEqual(dueAutoDriveAccounts([recent, stale, unauthorized], now, 0, now - 3 * 60_000), ['stale']);
});

test('local successful full sync still protects all accounts for four hours', () => {
  assert.deepEqual(dueAutoDriveAccounts([account('a', 9)], now, now - H, now - 3 * 60_000), []);
});

test('invalid or future server times never suppress a reconciliation', () => {
  assert.deepEqual(dueAutoDriveAccounts([
    { id:'invalid', fullDriveAccess:true, lastSyncAt:'not-a-date' },
    { id:'future', fullDriveAccess:true, lastSyncAt:new Date(now + H).toISOString() },
  ], now, 0, now - 3 * 60_000), ['invalid','future']);
});

test('manual synchronization, mutation reconciliation and storage implementation are untouched', () => {
  const main = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8');
  const drive = readFileSync(new URL('../src/features/drive/runDriveSync.ts', import.meta.url), 'utf8');
  const syncRow = readFileSync(new URL('../src/features/drive/DriveSyncRow.tsx', import.meta.url), 'utf8');
  const overview = readFileSync(new URL('../src/app/ProfileOverview.tsx', import.meta.url), 'utf8');
  assert.match(overview, /driveSyncEntry=\{<DriveSyncRow/);
  assert.match(main, /onSync: \(\) => void syncGoogleDrives\(\)/);
  assert.doesNotMatch(readFileSync(new URL('../src/features/profile/ProfileAdminPanel.tsx', import.meta.url), 'utf8'), /from '\.\.\/drive\/DriveSyncRow'/);
  assert.match(syncRow, /onClick=\{onSync\}/);
  assert.match(main, /void syncGoogleDrives\(dueAccountIds, true\)/);
  assert.match(readFileSync('src/features/drive/useDriveInteractionActivity.ts','utf8'), /document\.addEventListener\('pointerdown', noteInteraction/);
  assert.match(readFileSync('src/features/drive/useDriveInteractionActivity.ts','utf8'), /document\.removeEventListener\('pointerdown', noteInteraction/);
  assert.match(drive, /await loadPrivateData\(\);[\s\S]*?hn-cloud-drive-last-full-sync-v1/);
  assert.match(main, /runDriveSync\(accountIds, automatic, \{/);
});

test('D: authoritative recent account timestamp protects a second automatic device without changing the cooldown',()=>{
  assert.equal(isRecentDriveFullSync(account('a',1).lastSyncAt,now),true);
  assert.equal(isRecentDriveFullSync(account('a',4).lastSyncAt,now),false);
  assert.equal(isRecentDriveFullSync('invalid',now),false);
  assert.equal(isRecentDriveFullSync(account('a',-1).lastSyncAt,now),false);
  assert.equal(isRecentDriveFullSync(null,now),false);
  const worker=readWorkerImplementation();
  assert.ok(worker.includes('body?.auto === true && !body.pageToken && isRecentDriveFullSync(account.lastSyncAt, Date.now())'));
  const drive=readFileSync('src/features/drive/runDriveSync.ts','utf8');
  assert.ok(drive.includes('if (!finalCatalogConfirmed) {'));
  assert.ok(drive.includes('if (!finalCatalogConfirmed && (removedMedia > 0 || foldersFound > 0))'));
  assert.ok(drive.includes('finalCatalogConfirmed = refreshed != null'));
});


test('SQL06A temporary server pause rejects automatic first and continuation pages before any storage or provider call; manual unchanged',async()=>{
 const worker=readWorkerImplementation();
 const start=worker.indexOf("if (url.pathname === '/api/google/sync' && request.method === 'POST')");
 const end=worker.indexOf('      const store = googleStore(env);',start);
 assert.ok(start>worker.indexOf('if (!authenticated) {')&&end>start);
 const code=stripTypeScriptTypes('async function route(request,url,env){'+worker.slice(start,end)+'return new Response(null,{status:204});}}',{mode:'strip'});
 const route=new Function('json',code+';return route;')((body,init)=>Response.json(body,init));
 const url=new URL('https://fixture.invalid/api/google/sync');
 const call=(body,flag)=>route(new Request(url,{method:'POST',body:JSON.stringify(body)}),url,{GOOGLE_AUTO_FULL_SYNC_PAUSED:flag});
 for(const pageToken of [null,'next']){
  const body={accountId:'a',runId:'run',auto:true,pageToken};
  const paused=await call(body,'1');assert.equal(paused.status,409);assert.deepEqual(await paused.json(),{error:'drive_auto_sync_paused'});
  assert.equal((await call({...body,auto:false},'1')).status,204);
  assert.equal((await call(body,'0')).status,204);
  assert.equal((await call(body,undefined)).status,204);
 }
 assert.equal((await call({auto:false},'1')).status,400);
 const coordinator=readFileSync('src/features/drive/runDriveSync.ts','utf8');
 assert.match(coordinator,/if \(automatic && data.error === 'drive_auto_sync_paused'\) throw new Error\('AUTO_PAUSED'\)/);
 assert.ok(coordinator.indexOf("throw new Error('AUTO_PAUSED');",coordinator.indexOf("data.error === 'drive_auto_sync_paused'"))<coordinator.indexOf('foldersFound +='));
});


test('SQL07E1 repeated foreground effects share baseline request and confirmed account scope',async()=>{
 const owner={current:null};const scope=driveBaselineScope([account('b',5),account('a',9),account('b',5)]);
 assert.equal(scope,driveBaselineScope([account('a',1),account('b',1)]));
 assert.equal(driveBaselineScope([{...account('x',5),fullDriveAccess:false}]),'');
 let release,calls=0;
 const request=()=>{calls++;return new Promise(resolve=>{release=resolve;});};
 const first=ensureDriveBaseline(owner,scope,request);
 for(let i=0;i<30;i++)assert.equal(ensureDriveBaseline(owner,scope,request),first);
 await Promise.resolve();assert.equal(calls,1);release(true);await first;
 assert.equal(owner.current.ready,true);
 await ensureDriveBaseline(owner,scope,request);assert.equal(calls,1);
});

test('SQL07E1 failed or superseded baseline cannot authorize another scope; logout resets admission',async()=>{
 const owner={current:null};const a=driveBaselineScope([account('a',5)]),b=driveBaselineScope([account('b',5)]);
 await ensureDriveBaseline(owner,a,async()=>false);assert.equal(owner.current.ready,false);
 await ensureDriveBaseline(owner,a,async()=>{throw Error('offline');});assert.equal(owner.current.ready,false);
 let release;const old=ensureDriveBaseline(owner,a,()=>new Promise(resolve=>{release=resolve;}));await Promise.resolve();
 await ensureDriveBaseline(owner,b,async()=>false);release(true);await old;
 assert.equal(owner.current.scope,b);assert.equal(owner.current.ready,false);
 let releaseLogout;const pending=ensureDriveBaseline(owner,b,()=>new Promise(resolve=>{releaseLogout=resolve;}));await Promise.resolve();
 owner.current=null;releaseLogout(true);await pending;assert.equal(owner.current,null);
 await ensureDriveBaseline(owner,b,async()=>true);assert.equal(owner.current.ready,true);
});

test('SQL07E1 automatic baseline waits for confirmed online catalog; scope reset preserves original sync checks',()=>{
 const main=readFileSync('src/app/App.tsx','utf8');
 const start=main.indexOf('  const baselineScope=driveBaselineScope(googleAccounts);');
 const end=main.indexOf('    oauthAutoSyncStartedRef.current',start);
 const block=main.slice(start,end);
 assert.match(block,/!auth\?\.authenticated \|\| !fileSessionConfirmed \|\| awaitingOnlineSession \|\| catalogReadOnly \|\| !baselineScope/);
 assert.match(block,/ensureDriveBaseline\(foregroundSyncBaselineRef,baselineScope/);
 assert.match(block,/foregroundSyncBaselineRef.current\?\.scope!==baselineScope \|\| !foregroundSyncBaselineRef.current.ready/);
 assert.match(block,/void syncGoogleDrives\(dueAccountIds, true\)/);
 assert.equal((block.match(/\/api\/google\/auto-sync\/baseline/g)||[]).length,1);
});


test('SQL07E2 quota refresh waits for confirmed online view but preserves initial, visibility and forced refreshes',()=>{
 const main=readFileSync('src/app/App.tsx','utf8');
 const start=main.lastIndexOf('  useEffect(() => {',main.indexOf('    const handleQuotaVisibility ='));
 const end=main.indexOf('  useNativeUploadStatus(',start);
 const effect=main.slice(start,end);
 assert.match(effect,/!auth\?\.authenticated \|\| !fileSessionConfirmed \|\| awaitingOnlineSession \|\| catalogReadOnly \|\| !googleAccounts.length/);
 assert.equal((effect.match(/void refreshStorageQuotas\(\)/g)||[]).length,2);
 assert.match(effect,/\[auth\?\.authenticated, fileSessionConfirmed, awaitingOnlineSession, catalogReadOnly, googleAccounts.length, refreshStorageQuotas\]/);
 assert.equal((main.match(/refreshStorageQuotas\(true\)/g)||[]).length,4);
 const quota=readFileSync('src/features/drive/refreshStorageQuotas.ts','utf8');
 assert.match(quota,/if \(!force && now - quotaLastRefreshRef.current < 30_000\) return/);
 assert.match(quota,/if \(quotaRefreshInFlightRef.current\) return/);
});
