import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const url=source=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64');
const quotaUrl=url(read('src/services/drime-types.ts'));
const {hasValidDrimeQuotaBytes}=await import(quotaUrl);
const {unifiedStorage}=await import(url(read('src/features/profile/unifiedStorage.ts').replace('../../services/drime-types',quotaUrl)));
const {renderMediaDragFrame,renderFolderDragFrame}=await import(url(read('src/features/gallery/drag-runtime.ts')));

test('single byte predicate retains the previous quota arithmetic for every input class',()=>{
 const old=q=>Number.isSafeInteger(q.totalBytes)&&Number.isSafeInteger(q.usedBytes)&&Number.isSafeInteger(q.availableBytes)&&q.totalBytes>=0&&q.usedBytes>=0&&q.availableBytes===Math.max(0,q.totalBytes-q.usedBytes);
 const values=[undefined,null,-1,0,1,10,20,100,0.5,NaN,Infinity,'20',Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER+1];
 for(const totalBytes of values)for(const usedBytes of values)for(const availableBytes of values){
  const q={connected:true,totalBytes,usedBytes,availableBytes};
  assert.equal(hasValidDrimeQuotaBytes(q),old(q));
 }
 const google={connectedBytes:100,usedBytes:20,availableBytes:80};
 for(const [drime,connected] of [[null,false],[{connected:false},false],[{connected:1,totalBytes:10,usedBytes:3,availableBytes:7},false],[{connected:true,totalBytes:10,usedBytes:15,availableBytes:0,writeReady:false},true],[{connected:true,totalBytes:10,usedBytes:3,availableBytes:6},false]]){
   const actual=unifiedStorage(google,drime);
   assert.equal(actual.complete,connected);
   assert.equal(actual.connectedDrime,connected?drime:null);
   assert.deepEqual(actual.totals,connected?{connectedBytes:110,usedBytes:35,availableBytes:80}:google);
 }
});

test('both drag frames preserve edge thresholds, scroll direction, priority and hit-test ordering',()=>{
 const previousWindow=globalThis.window,previousDocument=globalThis.document;
 try{
 for(const height of [200,260,800,1200])for(const y of [0,114,115,116,height-146,height-145,height-144,height]){
   const expected=y<115?-10:y>height-145?10:null;
   for(const kind of ['folder','media']){
    const trace=[];
    globalThis.window={innerHeight:height,scrollBy(o){trace.push(['scroll',o]);}};
    globalThis.document={elementFromPoint(x,y){trace.push(['hit',x,y]);return null;}};
    const point={x:30,y},drag={startX:5,startY:10,key:'a',keys:['a'],targetFolderKey:null,targetMediaKey:null};
    const ghost={style:{setProperty(k,v){trace.push(['style',k,v]);},set transform(v){trace.push(['transform',v]);}}};
    if(kind==='folder')renderFolderDragFrame({drag,point,ghost});
    else renderMediaDragFrame({drag,point,ghost,onTargetsChanged(){assert.fail('no target');}});
    const prefix=kind==='folder'?[['transform',`translate3d(25px, ${y-10}px, 0) scale(1.03)`]]:[['style','--hn-media-drag-x','25px'],['style','--hn-media-drag-y',`${y-10}px`]];
    assert.deepEqual(trace,[...prefix,...(expected===null?[]:[['scroll',{top:expected,behavior:'auto'}]]),...(kind==='media'?[['hit',30,y]]:[])]);
   }
 }
 }finally{globalThis.window=previousWindow;globalThis.document=previousDocument;}
});
