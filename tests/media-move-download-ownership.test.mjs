import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const read=(p)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const pure=async(p)=>import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read(p),{mode:'strip'})).toString('base64'));
const app=readAppImplementation();
const dl=read('src/features/media/runMediaDownloads.ts');
const {runMediaDownloads}=await pure('src/features/media/runMediaDownloads.ts');
const {previewMediaMove,reconcileMediaRecords}=await pure('src/features/media/media-move.ts');

test('native download sends one batch of correctly escaped URLs and clears selection once',()=>{
 const pw=globalThis.window;const packets=[],messages=[];let clears=0;
 try {globalThis.window={HavanaNativeDownloads:{isAvailable:()=>true,downloadItems:s=>{packets.push(JSON.parse(s));return 2;}}};
  runMediaDownloads([{key:'a/b?',name:'Photo.jpg',mimeType:'image/jpeg'},{key:'video',name:'Video.mp4',mimeType:'video/mp4'}],m=>messages.push(m),()=>clears++);
  assert.deepEqual(packets[0].items.map(x=>x.url),['/api/media/a%2Fb%3F/content?download=1','/api/media/video/content?download=1']);
  assert.equal(packets.length,1);assert.equal(clears,1);assert.equal(messages[0],'2 descargas iniciadas.');
 }finally{globalThis.window=pw;}
});

test('browser fallback keeps original 180ms stagger and never requests media itself',()=>{
 const pw=globalThis.window,pd=globalThis.document,delay=[],links=[],messages=[];let clears=0;
 try{globalThis.window={HavanaNativeDownloads:{isAvailable:()=>true,downloadItems:()=>{throw Error('bridge');}},setTimeout:(cb,ms)=>{delay.push(ms);cb();}};
 globalThis.document={body:{appendChild:x=>links.push(x)},createElement:()=>({style:{},click(){this.clicked=true;},remove(){this.removed=true;}})};
 runMediaDownloads([{key:'some key',name:'a',mimeType:'image/jpeg'},{key:'b',name:'b',mimeType:'video/mp4'}],m=>messages.push(m),()=>clears++);
 assert.deepEqual(delay,[0,180]);assert.deepEqual(links.map(x=>x.href),['/api/media/some%20key/content?download=1','/api/media/b/content?download=1']);
 assert.ok(links.every(x=>x.clicked&&x.removed&&x.style.display==='none'));assert.equal(clears,1);assert.equal(messages[0],'2 descargas iniciadas.');
 }finally{globalThis.window=pw;globalThis.document=pd;}
});

test('move success and rollback preserve original item references and last response wins',()=>{
 const a={key:'a',folderKey:'root',name:'a'},b={key:'b',folderKey:null},c={key:'c',folderKey:'root'};const original=[a,b,c];
 const optimistic=previewMediaMove(original,new Set(['a','c']),'new');
 assert.deepEqual(optimistic.map(x=>x.folderKey),['new',null,'new']);assert.equal(optimistic[1],b);
 const updated={...optimistic[0],name:'server'};const merged=reconcileMediaRecords(optimistic,[updated]);
 assert.equal(merged[0],updated);assert.equal(merged[1],b);
 const rolled=reconcileMediaRecords(optimistic,[a,c]);assert.equal(rolled[0],a);assert.equal(rolled[1],b);assert.equal(rolled[2],c);
 assert.equal(reconcileMediaRecords(original,[{key:'a',name:'first'},{key:'a',name:'last'}])[0].name,'last');
 assert.equal(a.folderKey,'root');
});

test('one owner for downloads, existing guarded move and no private cache side effect',()=>{
 assert.match(app,/runMediaDownloads\(items, flashGalleryMessage/);
 assert.match(app,/previewMediaMove\(current, keySet, folderKey\)/);
 assert.equal((app.match(/await requestMediaMove\(keys, folderKey\)/g)||[]).length,2);
 assert.doesNotMatch(app,/postCloudMutation\('\/api\/media\/move'/);
 assert.equal((read('src/features/media/requestMediaMove.ts').match(/postCloudMutation\('\/api\/media\/move'/g)||[]).length,1);
 assert.match(app,/if \(denyOfflineWrite\(\)\) return/);
 assert.doesNotMatch(dl,/\bfetch\(|\bindexedDB\b|\blocalStorage\b/);
 assert.match(dl,/index \* 180/);
 assert.match(dl,/HavanaNativeDownloads/);
});
