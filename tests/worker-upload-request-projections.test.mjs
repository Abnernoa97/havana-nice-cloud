import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const source=read('worker/upload-request-projections.ts');
const {
  normalizeDriveUploadName,normalizeDriveUploadSize,normalizeDriveUploadMimeType,
  normalizeDriveUploadFolderKey,normalizeDriveUploadEventName,isValidDriveUploadInput,
  eligibleDriveUploadAccounts,projectDriveUploadAccountSummary,
  projectDriveChunkResumeOffset,projectDriveUploadMediaRecord,
}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));

test('cleanup 01: upload name keeps optional trim semantics',()=>{
  assert.equal(normalizeDriveUploadName('  a.jpg  '),'a.jpg');
  assert.equal(normalizeDriveUploadName('  '),'');
  assert.equal(normalizeDriveUploadName(undefined),undefined);
});
test('cleanup 02: all upload routes keep Number coercion',()=>{
  assert.equal(normalizeDriveUploadSize('100'),100);
  assert.equal(normalizeDriveUploadSize(undefined),0);
  assert.equal(normalizeDriveUploadSize(null),0);
  assert.ok(Number.isNaN(normalizeDriveUploadSize('bad')));
  assert.equal(normalizeDriveUploadSize(-5),-5);
});
test('cleanup 03: MIME fallback remains exact',()=>{
  assert.equal(normalizeDriveUploadMimeType(' image/jpeg '),'image/jpeg');
  assert.equal(normalizeDriveUploadMimeType(''),'application/octet-stream');
  assert.equal(normalizeDriveUploadMimeType(null),'application/octet-stream');
});
test('cleanup 04: empty target folder means root',()=>{
  assert.equal(normalizeDriveUploadFolderKey(' a '),'a');
  assert.equal(normalizeDriveUploadFolderKey('  '),null);
  assert.equal(normalizeDriveUploadFolderKey(undefined),null);
});
test('cleanup 05: upload event default remains RAÍZ',()=>{
  assert.equal(normalizeDriveUploadEventName(' Event '),'Event');
  assert.equal(normalizeDriveUploadEventName(' '),'RAÍZ');
  assert.equal(normalizeDriveUploadEventName(undefined),'RAÍZ');
});
test('cleanup 06: positive finite size and nonempty name are required',()=>{
  assert.equal(isValidDriveUploadInput('x',1),true);
  for(const size of [0,-1,NaN,Infinity])assert.equal(isValidDriveUploadInput('x',size),false);
  assert.equal(isValidDriveUploadInput(undefined,1),false);
  assert.equal(isValidDriveUploadInput('',1),false);
});
test('cleanup 07: identical quota ranking for fast, native and session uploads',()=>{
  const items=[
    {id:'unknown',quotaLimit:null,quotaUsage:null},
    {id:'first',quotaLimit:100,quotaUsage:10},
    {id:'second',quotaLimit:120,quotaUsage:30},
    {id:'short',quotaLimit:100,quotaUsage:99},
  ];
  const before=JSON.stringify(items);
  const ranked=eligibleDriveUploadAccounts(items,90);
  assert.deepEqual(ranked.map(x=>x.account.id),['first','second']);
  assert.deepEqual(ranked.map(x=>x.freeBytes),[90,90]);
  assert.strictEqual(ranked[0].account,items[1]);
  assert.deepEqual(eligibleDriveUploadAccounts(items,91),[]);
  assert.equal(JSON.stringify(items),before);
});
test('cleanup 08: shared account response never exposes refresh token',()=>{
  const account={id:'a',email:'a@example.test',displayName:'A',refreshToken:'secret'};
  assert.deepEqual(projectDriveUploadAccountSummary(account,123),{
    id:'a',email:'a@example.test',displayName:'A',freeBytes:123,
  });
});
test('cleanup 09: Google 308 with missing or partial Range',()=>{
  assert.equal(projectDriveChunkResumeOffset(null),0);
  assert.equal(projectDriveChunkResumeOffset(''),0);
  assert.equal(projectDriveChunkResumeOffset('bytes=0-0'),1);
  assert.equal(projectDriveChunkResumeOffset('bytes=0-1048575'),1048576);
  assert.equal(projectDriveChunkResumeOffset('BYTES=0-41'),42);
  assert.equal(projectDriveChunkResumeOffset('invalid'),0);
});
test('cleanup 10: upload recovery and fresh completion preserve different metadata',()=>{
  const upload={accountId:'acct',accountEmail:'x@example.test',fileName:'old.jpg',
    size:150,mimeType:'image/jpeg',eventName:'RAÍZ',folderKey:null,
    remoteId:'remote',remoteName:'new.jpg',remoteSize:170,remoteMimeType:'image/png'};
  const before=JSON.stringify(upload);
  const resumed=projectDriveUploadMediaRecord(upload,'key','date',null);
  assert.deepEqual(resumed,{
    key:'key',remoteId:'remote',accountId:'acct',accountEmail:'x@example.test',
    name:'new.jpg',size:170,mimeType:'image/png',eventName:'RAÍZ',
    folderKey:null,uploadedAt:'date',source:'app',
  });
  assert.equal(Object.hasOwn(resumed,'md5Checksum'),false);
  const file={id:'new-id',name:'newer.jpg',size:'202',mimeType:'image/webp',md5Checksum:'hash'};
  const completed=projectDriveUploadMediaRecord(upload,'new-key','new-date',file);
  assert.deepEqual(completed,{
    key:'new-key',remoteId:'new-id',accountId:'acct',accountEmail:'x@example.test',
    name:'newer.jpg',size:202,mimeType:'image/webp',eventName:'RAÍZ',
    folderKey:null,uploadedAt:'new-date',source:'app',
    md5Checksum:'hash',sha256Checksum:null,
  });
  assert.equal(JSON.stringify(upload),before);
});
test('Worker retains Google network calls, durable upload sessions and catalog ownership',()=>{
  const w=read('worker/index.ts');
  const start=w.indexOf("if (url.pathname === '/api/google/upload/fast'");
  const end=w.indexOf("if (url.pathname === '/api/oauth/google/start'",start);
  assert.ok(start>0&&end>start);
  const region=w.slice(start,end);
  assert.equal(region.split('eligibleDriveUploadAccounts(accounts, size)').length,4);
  assert.equal(region.split('projectDriveUploadAccountSummary(selected, eligible[0].freeBytes)').length,4);
  assert.equal(region.split('isValidDriveUploadInput(name, size)').length,4);
  assert.equal(region.split('projectDriveUploadMediaRecord(').length,3);
  for(const required of [
    "const name = rawName ? decodeURIComponent(rawName) : '';",
    'await refreshGoogleAccessToken(selected.refreshToken, env)',
    'await initiateDriveUpload(accessToken, name, type, size)',
    'await store.registerUploadSession(completedUpload)',
    'await store.registerMediaIdempotent(record)',
    'await store.deleteUploadSession(uploadKey)',
    'projectDriveChunkResumeOffset(committedRange)',
  ]) assert.ok(region.includes(required),'lost upload contract: '+required);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
});
