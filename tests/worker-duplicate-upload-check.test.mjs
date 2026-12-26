import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const policy = read('worker/duplicate-groups.ts');
const {
  normalizeDuplicateUploadCheck,
  buildDuplicateUploadCheckProjection,
} = await import(
  'data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(policy, { mode: 'strip' })).toString('base64')
);

const cloudItem = (key, props = {}) => ({
  key, name: 'Foto.jpg', size: 2048, mimeType: 'image/jpeg',
  folderKey: null, ...props,
});

test('upload preflight preserves invalid_request 400 boundary for empty or malformed batches', () => {
  for (const body of [
    null, undefined, {}, { files: null }, { files: [] },
    { files: 'a.jpg' }, { files: [null] },
    { files: [{ name: '', size: 2 }] },
    { files: [{ name: '  ', size: 2 }] },
    { files: [{ name: 'ok.jpg', size: 0 }] },
    { files: [{ name: 'ok.jpg', size: -1 }] },
    { files: [{ name: 'ok.jpg', size: 'not-a-number' }] },
    { files: [{ name: 'ok.jpg', size: Infinity }] },
  ]) {
    assert.equal(normalizeDuplicateUploadCheck(body), null);
  }
});

test('first 500 files only; keep original index, trimming, type defaults and coercion', () => {
  const files = Array.from({length: 503}, (_, i) => ({
    name: ' File ' + i + ' .jpg ', size: '2048',
    type: i === 0 ? '  ' : ' IMAGE/JPEG ',
  }));
  const snapshot = JSON.stringify(files);
  const parsed = normalizeDuplicateUploadCheck({ files });
  assert.equal(parsed.length, 500);
  assert.deepEqual(parsed[0], {
    index: 0, name: 'File 0 .jpg', size: 2048,
    type: 'application/octet-stream',
  });
  assert.deepEqual(parsed[499], {
    index: 499, name: 'File 499 .jpg', size: 2048,
    type: 'IMAGE/JPEG',
  });
  assert.equal(JSON.stringify(files),snapshot);
  const ignoredBad501 = [...files];
  ignoredBad501[500] = {name:'', size:NaN, type:0};
  assert.equal(normalizeDuplicateUploadCheck({files:ignoredBad501}).length,500);
});

test('cloud preflight matches case-insensitive NFC names and MIME, preserving first cloud record', () => {
  const nameComposed = 'Café.jpg';
  const files = normalizeDuplicateUploadCheck({ files: [
    {name: '  CAFE\u0301.JPG ', size: '2048', type:' IMAGE/JPEG '},
    {name: 'Unique.jpg', size: 100, type:'image/jpeg'},
    {name: ' unique.JPG ', size: 100, type: 'IMAGE/JPEG'},
    {name: 'Different.jpg', size: 100, type:'image/jpeg'},
  ]});
  assert.ok(files);
  const first = cloudItem('first', {name:nameComposed,folderKey:'album-a'});
  const second = cloudItem('second', {name:nameComposed,folderKey:'album-b'});
  const out = buildDuplicateUploadCheckProjection(files, [first,second]);
  assert.deepEqual(out, {
    checked:4,
    duplicates: [
      {index:0, source:'cloud', existingKey:'first', existingName:nameComposed,existingFolderKey:'album-a'},
      {index:2, source:'batch', duplicateOfIndex:1},
    ],
  });
  assert.equal(out.duplicates.some(x=>x.existingKey==='second'),false);
});

test('MIME and size mismatch do not match; same-file preflight never returns an exact deletion group', () => {
  const files=normalizeDuplicateUploadCheck({files:[
    {name:'Foto.jpg',size:2048,type:'image/png'},
    {name:'Foto.jpg',size:1024,type:'image/jpeg'},
    {name:'Foto.jpg',size:2048,type:'image/jpeg'},
    {name:'Foto.jpg',size:2048,type:'image/jpeg'},
  ]});
  const out=buildDuplicateUploadCheckProjection(files,[cloudItem('cloud')]);
  assert.deepEqual(out,{
    checked:4,
    duplicates:[
      {index:2,source:'cloud',existingKey:'cloud',existingName:'Foto.jpg',existingFolderKey:null},
      {index:3,source:'cloud',existingKey:'cloud',existingName:'Foto.jpg',existingFolderKey:null},
    ],
  });
  assert.equal('groups' in out, false);
  assert.equal('reclaimableBytes' in out, false);
});

test('authorized Worker stays the only owner of auth and catalog reads', () => {
  const worker = readWorkerImplementation();
  const start=worker.indexOf("if (url.pathname === '/api/media/duplicates' && request.method === 'POST')");
  const end=worker.indexOf("if (url.pathname === '/api/media/group' && request.method === 'POST')",start);
  const flow=worker.slice(start,end);
  assert.ok(start>=0 && end>start);
  assert.match(worker,/if \(!authenticated\) \{/);
  assert.match(flow,/normalizeDuplicateUploadCheck\(body\)/);
  assert.match(flow,/if \(!files\) \{[\s\S]*?invalid_duplicate_check[\s\S]*?status: 400/);
  assert.match(flow,/const existing = \(await googleStore\(env\)\.listDuplicateUploadCandidates\(\)\)/);
  assert.match(flow,/\.filter\(\(item\) => !item\.trashedAt\)/);
  assert.match(flow,/return json\(buildDuplicateUploadCheckProjection\(files, existing\)\)/);
  assert.ok(flow.indexOf('if (!files)')<flow.indexOf('googleStore(env)'), 'invalid upload check never queries catalog');
  assert.doesNotMatch(policy,/\bfetch\(|\bindexedDB\b|\bcaches\.|\.storage\.|getByName\(|\.put\(|\.delete\(|\blocalStorage\b/);
});

test('upload preflight shares the certified catalog and coalesces cold reads without crossing revisions',async()=>{
 const worker=readWorkerImplementation();
 const code=worker.slice(worker.indexOf('  async listDuplicateUploadCandidates('),worker.indexOf('  async listBootstrapAccounts('));
 assert.ok(code.length>0);
 const Store=new Function(stripTypeScriptTypes('class Store {\n'+code+'\n}',{mode:'strip'})+';return Store;')();
 const {CatalogReadCoalescer}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('worker/catalog-read-coalescer.ts'),{mode:'strip'})).toString('base64'));
 const {CatalogRevisionJournal}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('worker/catalog-revision-journal.ts'),{mode:'strip'})).toString('base64'));
 const s=new Store();
 s.catalogRevisionJournal=new CatalogRevisionJournal();
 s.certifiedSnapshotReads=new CatalogReadCoalescer();
 s.duplicateUploadReads=new CatalogReadCoalescer();
 let revision='r1',scans=0;
 const first=[cloudItem('first')],next=[cloudItem('second')];
 s.getCatalogRevision=async()=>revision;
 s.listMedia=async(label)=>{assert.equal(label,'duplicates-upload');scans++;return revision==='r1'?first:next;};
 s.certifiedSnapshotReads.rememberVerified(JSON.stringify([0,'r1']),{items:first});
 assert.deepEqual(await s.listDuplicateUploadCandidates(),first);
 assert.equal(scans,0);
 revision='r2';
 const result=await Promise.all(Array.from({length:20},()=>s.listDuplicateUploadCandidates()));
 assert.ok(result.every(items=>items===next));assert.equal(scans,1);
 assert.deepEqual(await s.listDuplicateUploadCandidates(),next);assert.equal(scans,1);
 const end=s.catalogRevisionJournal.beginUntrackedMutation();end();
 assert.deepEqual(await s.listDuplicateUploadCandidates(),next);assert.equal(scans,2);
 let unblock,started;
 const ready=new Promise(resolve=>{started=resolve;});
 revision='r3';
 s.listMedia=async()=>{scans++;if(revision==='r3'){started();await new Promise(resolve=>{unblock=resolve;});return first;}return next;};
 const pending=s.listDuplicateUploadCandidates();await ready;revision='r4';unblock();
 assert.deepEqual(await pending,next,'a changed revision must use the original fresh read');
 assert.equal(scans,4);
 assert.doesNotMatch(code,/\.storage\.|\.put\(|\.delete\(|fetch\(/);
});


test('SQL-04A: analysis, recheck and upload preflight share only the same verified revision',async()=>{
 const worker=readWorkerImplementation();
 const routeStart=worker.indexOf("if (url.pathname === '/api/media/duplicates' && request.method === 'GET')");
 const routeEnd=worker.indexOf("if (url.pathname === '/api/media/duplicates' && request.method === 'POST')",routeStart);
 assert.ok(routeStart>=0&&routeEnd>routeStart);
 const route=worker.slice(routeStart,routeEnd);
 assert.match(route,/await store\.listDuplicateUploadCandidates\('duplicates-analysis'\)/);
 assert.match(route,/await store\.listDuplicateUploadCandidates\('duplicates-analysis-recheck'\)/);
 assert.doesNotMatch(route,/await store\.listMedia\(/);
 assert.match(worker,/duplicateUploadReads = new CatalogReadCoalescer<MediaRecord\[\]>\(8_000_000,true\)/);
 const sourceStart=worker.indexOf('  async listDuplicateUploadCandidates(');
 const sourceEnd=worker.indexOf('  async listBootstrapAccounts(',sourceStart);
 assert.ok(sourceStart>=0&&sourceEnd>sourceStart);
 const Store=new Function(stripTypeScriptTypes('class Store {\n'+worker.slice(sourceStart,sourceEnd)+'\n}',{mode:'strip'})+';return Store;')();
 const {CatalogReadCoalescer}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('worker/catalog-read-coalescer.ts'),{mode:'strip'})).toString('base64'));
 const {CatalogRevisionJournal}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('worker/catalog-revision-journal.ts'),{mode:'strip'})).toString('base64'));
 const store=new Store();
 store.catalogRevisionJournal=new CatalogRevisionJournal();
 store.certifiedSnapshotReads=new CatalogReadCoalescer(8_000_000,true);
 store.duplicateUploadReads=new CatalogReadCoalescer(8_000_000,true);
 let revision='initial',scans=[];
 let rows=Array.from({length:9100},(_,i)=>({...cloudItem('item'+i),name:'photo-'+i+'-'+('x'.repeat(220))}));
 assert.ok(JSON.stringify(rows).length>2_000_000&&JSON.stringify(rows).length<8_000_000);
 store.getCatalogRevision=async()=>revision;
 store.listMedia=async(operation)=>{scans.push(operation);return rows;};
 for(let pass=0;pass<20;pass++){
   assert.strictEqual(await store.listDuplicateUploadCandidates('duplicates-analysis'),rows);
   // Real enrichment changes the revision and may change the catalog rows.
   const end=store.catalogRevisionJournal.beginUntrackedMutation();
   rows=rows.map((row,i)=>i===pass?{...row,sha256Checksum:'a'.repeat(64)}:row);
   revision='enriched-'+pass;
   end();
   assert.strictEqual(await store.listDuplicateUploadCandidates('duplicates-analysis-recheck'),rows);
 }
 assert.equal(scans.length,21,'20 changed passes need one initial + 20 fresh rechecks, never 40 scans');
 assert.equal(scans.filter(x=>x==='duplicates-analysis').length,1);
 assert.equal(scans.filter(x=>x==='duplicates-analysis-recheck').length,20);
 assert.strictEqual(await store.listDuplicateUploadCandidates(),rows);
 for(let pass=0;pass<20;pass++)
   assert.strictEqual(await store.listDuplicateUploadCandidates('duplicates-analysis'),rows);
 assert.equal(scans.length,21,'unchanged checks do not scan again');
 // Revision changes without a journal edge also invalidate the exact snapshot.
 revision='external';
 rows=rows.slice(1);
 assert.strictEqual(await store.listDuplicateUploadCandidates('duplicates-analysis'),rows);
 assert.equal(scans.length,22);
 // An untracked barrier cannot serve a previously cached catalog.
 const finish=store.catalogRevisionJournal.beginUntrackedMutation();
 assert.strictEqual(await store.listDuplicateUploadCandidates('duplicates-analysis'),rows);
 assert.equal(scans.length,23);finish();
});
