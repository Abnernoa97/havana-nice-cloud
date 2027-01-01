import test from 'node:test';
import assert from 'node:assert/strict';
import {albumWarmLimit,albumWarmAccess,warmNativeAlbumWindow,NATIVE_ALBUM_WARM_LIMIT} from '../src/features/gallery/native-album-warmup.ts';
const item=(i,patch={})=>({key:'key-'+i,accountId:'google:a',mimeType:'image/jpeg',uploadedAt:'r1',...patch});
test('window estimation stays bounded for dense or tiny screens',()=>{
 for(const density of [0,1,2,3])for(const [w,h] of [[360,800],[432,960],[800,1200],[100,10000]])
   assert.ok(albumWarmLimit(density,w,h)>0&&albumWarmLimit(density,w,h)<=NATIVE_ALBUM_WARM_LIMIT);
});
test('only current local permission and exact online revision are admitted',()=>{
 const row=item(1);
 assert.equal(albumWarmAccess(row,'pending',null),null);
 assert.equal(albumWarmAccess(row,'online',null),null);
 assert.equal(albumWarmAccess(row,'online',new Map([[row.key,{...row,driveModifiedAt:'r2'}]])),null);
 assert.equal(albumWarmAccess({...row,driveTrashed:true},'offline',null),null);
 assert.equal(albumWarmAccess({...row,mimeType:'audio/mp3'},'offline',null),null);
 assert.equal(albumWarmAccess(row,'offline',null).offlineOptIn,true);
 assert.equal(albumWarmAccess(row,'online',new Map([[row.key,row]])).catalogItem,row);
});
test('only the first window is touched; one small read at a time, skips warm and unadmitted rows',async()=>{
 const records=Array.from({length:20219},(_,i)=>item(i));let active=0,max=0;const reads=[],decoded=[];
 await warmNativeAlbumWindow(records,'offline',null,120,new AbortController().signal,{
   eligible:r=>r.key!=='key-2',warm:r=>r.key==='key-3',
   read:async(r,a,o)=>{assert.equal(o.speculative,true);assert.equal(o.priority(),0);max=Math.max(max,++active);reads.push(r.key);await Promise.resolve();active--;return true;},
   decode:async(r)=>decoded.push(r.key)
 });
 assert.equal(max,1);assert.equal(reads.length,22);assert.deepEqual(decoded,reads);
 assert.equal(reads.at(-1),'key-23');
});
test('cancel stops other images, no decode of a late hit',async()=>{
 const c=new AbortController();let reads=0,decodes=0;
 await warmNativeAlbumWindow([item(1),item(2)],'offline',null,24,c.signal,{
  eligible:()=>true,warm:()=>false,read:async()=>{reads++;c.abort();return true;},decode:async()=>{decodes++;}
 });
 assert.equal(reads,1);assert.equal(decodes,0);
});
