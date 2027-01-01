import test from 'node:test';
import assert from 'node:assert/strict';
import {parseNativePhotoCauses,nativePhotoActualErrors,summarizeNativePhotoCauses} from '../src/features/offline/native-photo-causes.ts';
test('exact per-provider distinctions: held and cooldown are not transfer errors',()=>{
 const raw={'drime.thumbnail.held':6000,'drime.preview.noProof':300,'google.thumbnail.missing':8,'drime.thumbnail.grid':50,'google.preview.cooldown':20,'drime.preview.rejected':3};
 const causes=parseNativePhotoCauses(raw,7000,8,6373);
 assert.deepEqual(causes,raw);
 assert.equal(nativePhotoActualErrors(causes,6381),11);
 assert.equal(summarizeNativePhotoCauses(causes).find(x=>x.provider==='drime'&&x.kind==='thumbnail').held,6000);
});
test('malformed or incomplete diagnostics never erase existing counts',()=>{
 for(const value of [null,[],{'drime.thumbnail.held':-1},{'drime.thumbnail.held':1},{'private.id.held':2}]){
   assert.equal(parseNativePhotoCauses(value,10,0,2),undefined);
 }
 assert.equal(nativePhotoActualErrors(undefined,2),2);
});
test('terminal failed transfer is separate from missing and unverified',()=>{
 const causes=parseNativePhotoCauses({'google.preview.failed':1},1,0,0);
 assert.equal(nativePhotoActualErrors(causes,0),1);
 assert.equal(parseNativePhotoCauses({'google.preview.failed':2},2,0,0),undefined);
});
