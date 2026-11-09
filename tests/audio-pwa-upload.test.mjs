import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const text=readFileSync(new URL('../src/features/audio/mp3-upload.ts',import.meta.url),'utf8');
const mod=await import('data:text/javascript;base64,'+
  Buffer.from(stripTypeScriptTypes(text,{mode:'strip'})).toString('base64'));
const {isMp3File,formatAudioBytes,fetchAudioLibrary,uploadMp3File}=mod;
const file=(name,type,content)=>Object.assign(new Blob([content],{type}),{name});
const json=(body,status=200)=>new Response(JSON.stringify(body),{
  status,headers:{'content-type':'application/json'},
});

test('PWA admits one valid MP3 at a time without touching native picker',()=>{
  assert.equal(isMp3File(file('demo.mp3','audio/mpeg','123')),true);
  assert.equal(isMp3File(file('demo.MP3','','123')),true);
  assert.equal(isMp3File(file('demo.mp3','application/octet-stream','123')),true);
  for(const f of [
    file('photo.jpg','image/jpeg','123'),file('video.mp4','video/mp4','123'),
    file('demo.wav','audio/wav','123'),file('demo.mp3','video/mp4','123'),
    file('demo.mp3','audio/mpeg',''),
  ]) assert.equal(isMp3File(f),false);
  assert.equal(formatAudioBytes(4),'4 B');
  assert.equal(formatAudioBytes(1024),'1.0 KB');
  assert.equal(formatAudioBytes(1048576),'1.0 MB');
});

test('PWA uploads MP3 in resumable chunks and confirms isolated record',async()=>{
  const calls=[], progress=[];
  const mock=async (url,opts)=>{
    calls.push({url,opts});
    if(url==='/api/audio/upload/session')
      return json({uploadKey:'audio-test-session',chunkSize:4});
    if(url==='/api/audio/upload/chunk'){
      const offset=Number(opts.headers['x-upload-start']);
      assert.equal(opts.headers['x-upload-key'],'audio-test-session');
      assert.ok(opts.body instanceof Blob);
      assert.equal(opts.credentials,'same-origin');
      assert.ok(opts.body.size<=4);
      if(offset===8)return json({complete:true,item:{
        key:'saved',name:'demo.mp3',size:9,mimeType:'audio/mpeg',uploadedAt:'2026-11-09'
      }});
      return json({complete:false,nextOffset:offset+opts.body.size});
    }
    throw Error('Unexpected path '+url);
  };
  const result=await uploadMp3File(file('demo.mp3','audio/mpeg','123456789'),v=>progress.push(v),mock);
  assert.equal(result.key,'saved');
  assert.deepEqual(calls.map(c=>c.url),[
    '/api/audio/upload/session','/api/audio/upload/chunk',
    '/api/audio/upload/chunk','/api/audio/upload/chunk'
  ]);
  assert.deepEqual(calls.slice(1).map(c=>Number(c.opts.headers['x-upload-start'])),[0,4,8]);
  assert.deepEqual(progress,[0,44,89,100]);
  assert.equal(JSON.parse(calls[0].opts.body).name,'demo.mp3');
  assert.ok(calls.every(c=>c.opts.credentials==='same-origin'));
});

test('invalid MP3 never creates a Drive upload session',async()=>{
  let count=0;
  await assert.rejects(uploadMp3File(file('bad.jpg','image/jpeg','123'),()=>{},async()=>{
    count++;return json({});
  }),/MP3 válido/);
  assert.equal(count,0);
});

test('quota and unauthorized session failures are explicit and do not upload chunks',async()=>{
  for(const [status,message] of [[413,/espacio/],[401,/sesión caducó/]]){
    let count=0;
    await assert.rejects(uploadMp3File(file('ok.mp3','audio/mpeg','abc'),()=>{},async ()=>{
      count++;return json({error:'no'},status);
    }),message);
    assert.equal(count,1);
  }
});

test('missing MP3 completion confirmation never presents a successful record',async()=>{
  let calls=0;
  await assert.rejects(uploadMp3File(file('test.mp3','audio/mpeg','1'),()=>{},async(url)=>{
    calls++;
    return url.includes('/session')?json({uploadKey:'q',chunkSize:9}):json({complete:true});
  }),/falta confirmar su registro/);
  assert.equal(calls,2);
});

test('separate list always requests AUDIO, never /api/media',async()=>{
  const calls=[];
  const list=await fetchAudioLibrary(async(url,opts)=>{
    calls.push({url,opts});return json({items:[{key:'one',name:'demo.mp3',size:5}]});
  });
  assert.equal(list.length,1);
  assert.equal(calls[0].url,'/api/audio');
  assert.equal(calls[0].opts.cache,'no-store');
  assert.equal(calls[0].opts.credentials,'same-origin');
  await assert.rejects(fetchAudioLibrary(async()=>json({error:'down'},503)),/biblioteca/);
});

test('MP3 upload accepts a target AUDIO folder without changing the default root contract',async()=>{
  const calls=[];
  const fileToSave=file('song.mp3','audio/mpeg','123');
  const mock=async(path,options)=>{
    calls.push({path,options});
    if(path.endsWith('/session'))return json({uploadKey:'abc',chunkSize:4});
    return json({complete:true,item:{
      key:'song-key',name:'song.mp3',size:3,mimeType:'audio/mpeg',
      folderKey:'folder-id',uploadedAt:'2026-11-09'
    }});
  };
  const item=await uploadMp3File(fileToSave,()=>{},mock,'folder-id');
  assert.equal(item.folderKey,'folder-id');
  assert.deepEqual(JSON.parse(calls[0].options.body),{
    name:'song.mp3',size:3,type:'audio/mpeg',folderKey:'folder-id'
  });
  const root=await uploadMp3File(fileToSave,()=>{},mock);
  assert.equal(root.key,'song-key');
  assert.equal('folderKey' in JSON.parse(calls[2].options.body),false);
});
