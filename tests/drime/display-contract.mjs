import test from 'node:test';
import assert from 'node:assert/strict';
import {m,bytes,item,intent,remote,claim,saved,port} from './display-fixture.mjs';

test('display JPEG contract checks actual dimensions, rejects malformed or oversized bytes',async()=>{
 assert.deepEqual(m.displayJpegDimensions(bytes),{width:12,height:8});
 assert.equal(await m.displayIntent(new Uint8Array(1024*1024+1)),null);
 assert.equal(await m.displayIntent(Uint8Array.of(255,216,255,217)),null);
 assert.equal(m.claimDisplay(item,{...intent,width:1601},undefined,2000000,0),null);
});
test('only a live confirmed Drime original can claim separate capacity once',()=>{
 assert.ok(claim());assert.equal(m.claimDisplay(item,intent,claim(),2000000,0),null);
 assert.equal(m.claimDisplay(item,intent,undefined,1000000+intent.size-1,1000000),null);
 for(const patch of [{storageProvider:'google-drive'},{accountId:'wrong'},{trashedAt:'now'},{driveTrashed:true},{sha256Checksum:null},{mimeType:'video/mp4'}])assert.equal(m.claimDisplay({...item,...patch},intent,undefined,2000000,0),null);
 for(const patch of [{remoteId:'1'},{remoteHash:'thumb'},{remoteId:'2'},{name:'other.jpg'},{size:bytes.length+1}])assert.equal(m.recordDisplayReceipt(claim(),item,{...remote,...patch}),null);
 assert.equal(m.recordDisplayReceipt(claim(),{...item,uploadedAt:'changed'},remote),null);
});
test('receipt verification uses private parent and derivative, exact bytes and actual dimensions',async()=>{
 const p=port();const v=await m.verifyDisplay(saved(),item,p);assert.equal(v.stage,'verified');assert.deepEqual(p.calls,['1','3','preview-bytes']);
 assert.equal(await m.verifyDisplay(saved(),item,port({privateEntry:false})),null);
 assert.equal(await m.verifyDisplay(saved(),item,port({name:'wrong.jpg'})),null);
 const corrupt=bytes.slice();corrupt[corrupt.length-3]^=1;assert.equal(await m.verifyDisplay(saved(),item,port({body:corrupt})),null);
 assert.equal(await m.verifyDisplay({...saved(),intent:{...intent,width:13}},item,port()),null);
 assert.equal(await m.verifyDisplay(saved(),{...item,trashedAt:'today'},port()),null);
});
test('verified attach is atomic projection, never overwrites or alters original; deletion identity independent',async()=>{
 const v=await m.verifyDisplay(saved(),item,port());
 const a=m.attachDisplay(v,item,1000000+intent.size);assert.equal(a.reserved,1000000);assert.equal(a.journal.stage,'attached');const {drimeDisplayPreview,...original}=a.record;assert.deepEqual(original,item);assert.deepEqual(m.displayDeletionIdentity(a.record),drimeDisplayPreview);
 assert.equal(m.attachDisplay(saved(),item,2000000),null);assert.equal(m.attachDisplay(v,item,intent.size-1),null);assert.equal(m.attachDisplay(v,a.record,2000000),null);assert.equal(m.attachDisplay(v,{...item,remoteHash:'changed'},2000000),null);
 assert.equal(m.displayDeletionIdentity({...a.record,drimeDisplayPreview:{...drimeDisplayPreview,remoteId:'2'}}),null);
 assert.equal(m.claimDisplay(item,intent,claim(),2000000,0),null,'ambiguous claim must not authorize repeat');
});

