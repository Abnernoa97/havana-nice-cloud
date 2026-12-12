import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {auditCssSources} from '../scripts/css-audit.mjs';

const files=execFileSync('git',['ls-files','--','src','worker','integrations','android/app/src/main/java'],{encoding:'utf8'}).trim().split(/\r?\n/).filter(p=>/\.(?:ts|tsx|mts|mjs|js|css|kt|java)$/.test(p));
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const native='android/app/src/main/java/com/havananice/cloud/';
const sources=new Map(files.map(p=>[p,read(p)]));

test('P1 D/E/F: tracked production sources across all four roots have no empty or byte-identical modules',()=>{
 const hashes=new Map(),counts={src:0,worker:0,integrations:0,android:0};
 for(const [path,body] of sources){
  assert.ok(body.trim().length>0,'Blank source '+path);
  assert.doesNotMatch(path,/(?:^|\/)(?:backup|backups|copies|tmp|temp)(?:\/|$)/i);
  const hash=createHash('sha256').update(body).digest('hex');
  assert.ok(!hashes.has(hash),path+' duplicates '+hashes.get(hash));
  hashes.set(hash,path);
  counts[path.split('/')[0]]++;
 }
 for(const key of Object.keys(counts)) assert.ok(counts[key]>0,key);
 console.log('P1 SOURCE INVENTORY '+JSON.stringify({counts,total:files.length,exactDuplicates:0,blank:0}));
});

test('P1 D/F: native public top-level declaration names and Android manifest component owners are unique',()=>{
 const declarations=new Map();
 for(const [path,body] of sources){
  if(!path.startsWith(native)||!path.endsWith('.kt'))continue;
  assert.match(body,/^package com\.havananice\.cloud\s/m);
  assert.ok(path.slice(native.length).includes('/'),'Native owner must have a folder: '+path);
  for(const m of body.matchAll(/^(?:(?:public|internal|open|abstract|sealed|data|enum|annotation|value|actual|expect|fun)\s+)*(?:class|object|interface|typealias)\s+(\w+)/gm)){
   assert.ok(!declarations.has(m[1]),m[1]+' declared in '+declarations.get(m[1])+' and '+path);
   declarations.set(m[1],path);
  }
 }
 const manifest=read('android/app/src/main/AndroidManifest.xml');
 for(const m of manifest.matchAll(/android:name="\.(\w+)"/g))assert.ok(declarations.has(m[1]),'Missing manifest owner '+m[1]);
 for(const owner of ['MainActivity','NativeVideoActivity','NativeUploadJobService','UploadWorker','NativeUploadRunner','NativeUploadExecutionLock','UploadStore','NativeDrimeUpload','NativeGoogleUpload'])assert.ok(declarations.has(owner),owner);
 console.log('P1 NATIVE DECLARATIONS '+JSON.stringify({nonPrivateTopLevelTypes:declarations.size,manifestOwnersVerified:true}));
});

test('P1 D/G: both Android schedulers share the same lock, runner and durable queue; no old pair engine',()=>{
 const worker=read(native+'uploads/UploadWorker.kt'),job=read(native+'uploads/NativeUploadJobService.kt');
 for(const body of [worker,job]){
  assert.match(body,/NativeUploadExecutionLock\.run\(applicationContext\)/);
  assert.match(body,/NativeUploadRunner\(applicationContext, notifications\)/);
 }
 assert.equal([...sources.values()].filter(x=>/\bclass NativeUploadRunner\b/.test(x)).length,1);
 assert.equal([...sources.values()].filter(x=>/\bobject NativeUploadExecutionLock\b/.test(x)).length,1);
 assert.equal([...sources.values()].filter(x=>/\bobject UploadStore\b/.test(x)).length,1);
 assert.doesNotMatch(worker,/runDrimePair|DrimePairOutcome|runDrimeContinuousCandidate/);
 assert.match(worker,/runDrimeContinuous\(next, \{ isStopped \}/);
 assert.match(worker,/beforeGoogle = \{ awaitFirst\(\); usedGoogle = true \}/);
});

test('P1 G: CSS ownership and residual candidates remain explicit',()=>{
 const a=auditCssSources();
 assert.deepEqual(a.exactDuplicateCssGroups,[]);
 assert.deepEqual(a.missingReferencedCssFiles,[]);
 assert.deepEqual(a.unownedCssFiles,[]);
 assert.deepEqual(a.obsoletePatchCssFiles,[]);
 assert.ok(a.potentialOrphans.every(x=>x.name==='stf__wrapper'));
 assert.match(read('src/features/books/BooksPageFlip.tsx'),/new PageFlip\(/);
 console.log('P1 CSS REMAINING '+JSON.stringify({overlaps:a.withinFileSelectorRepetitions.filter(x=>x.repeatedProperties.length),externalSelectors:a.potentialOrphans,sharedValueCandidates:a.repeatedSelectors.filter(x=>x.differingValues.length).length}));
});
