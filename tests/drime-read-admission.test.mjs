import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const load=async p=>import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(readFileSync(p,'utf8'),{mode:'transform'})).toString('base64'));
test('Drime read admission is bounded across clients and preserves a separate original path',async()=>{
 const {DrimeReadAdmission}=await load('integrations/drime/read-admission.ts');const a=new DrimeReadAdmission();
 assert.equal(a.admit('thumbnail',1000),0);assert.equal(a.admit('thumbnail',1000),0);assert.equal(a.admit('thumbnail',1000),0);assert.equal(a.admit('thumbnail',1000),1);
 assert.equal(a.admit('media',1000),0);assert.equal(a.admit('thumbnail',1700),0);a.cooldown(60,2000);
 assert.equal(a.admit('media',2001),60);assert.equal(a.admit('thumbnail',2001),60);assert.equal(a.admit('media',62000),0);
});
test('read delivery preserves provider rate-limit status and Retry-After',async()=>{
 const {deliverDrimeMedia,deliverDrimeThumbnail}=await load('integrations/drime/delivery.ts');
 const record={storageProvider:'drime',accountId:'drime:primary',remoteId:'1',remoteHash:'hash',size:4,mimeType:'image/jpeg',name:'test.jpg'};
 const limited=()=>new Response(null,{status:429,headers:{'retry-after':'47'}});
 const service={readMedia:async()=>limited(),readThumbnail:async()=>limited()};
 for(const r of [await deliverDrimeMedia(service,record,null,false),await deliverDrimeThumbnail(service,record)]){assert.equal(r.status,429);assert.equal(r.headers.get('retry-after'),'47');assert.match(r.headers.get('cache-control'),/no-store/);}
});
