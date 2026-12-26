import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  projectScannedDuplicateGroups,keepDuplicateGroupSelections,protectedDuplicateReviewKey,
  excludeQueuedDuplicateItems,disposableExactDuplicateKeys,
} from '../src/duplicate-projections-test-build.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const it=(key,size=100)=>({key,name:key,size,mimeType:'image/jpeg'});
const g=(id,items)=>({id,kind:'exact',items,count:items.length,reclaimableBytes:0});

test('duplicate scan projection hides pending Trash copies and keeps the largest exact original',()=>{
 const base=[g('g1',[it('a',100),it('b',70),it('c',40)]),g('g2',[it('d',10),it('e',10)])];
 const original=structuredClone(base);
 const projected=projectScannedDuplicateGroups(base,new Set(['c']));
 assert.deepEqual(projected.map(x=>[x.id,x.count,x.reclaimableBytes]),[['g1',2,70],['g2',2,10]]);
 assert.equal(projected[0].items[0],base[0].items[0]);
 assert.deepEqual(base,original);
 const after=excludeQueuedDuplicateItems(projected,new Set(['a']));
 assert.equal(after.length,1);assert.deepEqual(after[0].items.map(x=>x.key),['d','e']);
});

test('optimistic queued deletion preserves unaffected group object references',()=>{
 const base=[g('1',[it('a'),it('b'),it('c')]),g('2',[it('d'),it('e')])];
 const result=excludeQueuedDuplicateItems(base,new Set(['a']));
 assert.deepEqual(result.map(x=>x.items.map(y=>y.key)),[['b','c'],['d','e']]);
 assert.equal(result[1],base[1]);assert.notEqual(result[0],base[0]);
 const keep=keepDuplicateGroupSelections({'1':'c','2':'not-present'},result);
 assert.deepEqual(keep,{'1':'c','2':'d'});
});

test('exact-duplicate review protects chosen copy and never empties a group',()=>{
 const group=g('x',[it('a'),it('b'),it('c')]);const media=[it('a'),it('b'),it('c')];
 assert.equal(protectedDuplicateReviewKey(['a','b'],'x',media,{'x':'b'}),'b');
 assert.equal(protectedDuplicateReviewKey(['a','b'],'x',media,{'x':'absent'}),'a');
 assert.equal(protectedDuplicateReviewKey(['missing'],'x',media,{}),null);
 assert.deepEqual(disposableExactDuplicateKeys(group,media,new Set(),{'x':'b'}),['a','c']);
 assert.deepEqual(disposableExactDuplicateKeys(group,[it('a')],new Set(),{'x':'b'}),[]);
 assert.deepEqual(disposableExactDuplicateKeys(group,media,new Set(['b','c']),{'x':'b'}),[]);
 assert.deepEqual(disposableExactDuplicateKeys(group,media,new Set(['a']),{'x':'a'}),['c']);
 assert.deepEqual(group.items.map(x=>x.key),['a','b','c']);
});

test('no automatic hashing, worker startup, network or storage side effects in duplicate projections',()=>{
 const owner=read('src/features/duplicates/scan-projections.ts');const app=readAppImplementation();
 assert.doesNotMatch(owner,/fetch\(|new Worker\(|localStorage|indexedDB|setTimeout\(|\bcrypto\./);
 assert.match(app,/if \(semanticIndexingRef.current \|\| duplicateScanInFlightRef.current\) return/);
 assert.match(app,/const maxPasses = fullScan \? 120 : 1/);
 assert.match(app,/if \(fullScan && stalledPasses >= 4\) break/);
 assert.match(app,/await runAiVisualScan\(null, 'all'\)/);
 assert.match(app,/return protectedDuplicateReviewKey\(/);
});


test('IA01 duplicate review opens without speculative scans and aborts when leaving',()=>{
 const app=readAppImplementation(),screen=read('src/features/duplicates/DuplicatesScreen.tsx');
 assert.doesNotMatch(app,/if \(!showDuplicates\) return;\s*void loadDuplicateGroups\(true\)/);
 assert.match(app,/useEffect\(\(\) => \(\) => duplicateScanInFlightRef.current\?\.abort\(\), \[showDuplicates, showAiPanel\]\)/);
 assert.match(app,/signal: controller.signal/);
 assert.match(app,/if \(semanticIndexingRef.current \|\| controller.signal.aborted\) break/);
 assert.match(app,/if \(!latest \|\| controller.signal.aborted\) break/);
 assert.match(app,/if \(!await loadDuplicateGroups\(true\)\) return/);
 assert.match(screen,/Análisis pendiente/);assert.match(screen,/El análisis solo comienza cuando lo solicitas/);
});
