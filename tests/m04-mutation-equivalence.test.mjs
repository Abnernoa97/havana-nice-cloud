import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const url=(path,deps={})=>{
  let source=read(path);
  for (const [specifier,replacement] of Object.entries(deps)) {
    source=source.replace("from '"+specifier+"'", "from '"+replacement+"'");
  }
  return 'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64');
};
const transport=url('src/services/mutation-client.ts');
const {requestMediaMove}=await import(url('src/features/media/requestMediaMove.ts',{'../../services/mutation-client':transport}));
const {createFolderActions}=await import(url('src/features/gallery/folder-actions.ts',{
  '../../services/mutation-client':transport,
  './catalog':url('src/features/gallery/catalog.ts'),
  './folder-selection':url('src/features/gallery/folder-selection.ts'),
}));
const response=(body,status=200)=>new Response(JSON.stringify(body),{status});
function assertPost(call,path,payload) {
  assert.deepEqual(call,[path,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify(payload)}]);
}
test('one media move uses exact previous HTTP contract for root, folder and ordered keys',async()=>{
  const previous=globalThis.fetch, calls=[], items=[{key:'b',folderKey:null},{key:'a',folderKey:null}];
  try {
    globalThis.fetch=async(...args)=>{calls.push(args);return response({items});};
    assert.deepEqual(await requestMediaMove(['b','a'],null),items);
    assert.deepEqual(await requestMediaMove(['b'],'target'),items);
    assertPost(calls[0],'/api/media/move',{keys:['b','a'],folderKey:null});
    assertPost(calls[1],'/api/media/move',{keys:['b'],folderKey:'target'});
    assert.equal(calls.length,2);
  } finally { globalThis.fetch=previous; }
});
test('media move retains server error, missing and unreadable response, and network failure semantics',async()=>{
  const previous=globalThis.fetch;
  try {
    for (const [reply,message] of [
      [()=>response({error:'provider error'},409),'provider error'],
      [()=>response({items:[{key:'x'}]},403),'No se pudieron mover los archivos.'],
      [()=>response({}),'No se pudieron mover los archivos.'],
      [()=>new Response('bad json'),'No se pudieron mover los archivos.'],
      [()=>{throw new Error('network down');},'network down'],
    ]) {
      globalThis.fetch=async()=>reply();
      await assert.rejects(requestMediaMove(['x'],'target'),{message});
    }
    globalThis.fetch=async()=>response({items:[]});
    assert.deepEqual(await requestMediaMove(['x'],'target'),[]);
  } finally {globalThis.fetch=previous;}
});
function folderScenario({rename='New album',deny=false}={}) {
  const original={key:'a',name:'Original',parentKey:null,sortOrder:0};
  const sibling={key:'b',name:'Sibling',parentKey:null,sortOrder:1};
  const child={key:'c',name:'Child',parentKey:'a',sortOrder:0};
  let folders=[original,sibling,child];
  const trace=[],version={current:10},calls=[];
  const action=createFolderActions({
    denyOfflineWrite:()=>deny,folderAction:original,folderRename:rename,folders,mediaItems:[],
    currentFolderKey:null,privateDataReadVersionRef:version,
    setFolders:fn=>{folders=fn(folders);trace.push(['folders',folders[0].name,folders[0].parentKey,version.current]);},
    setMediaItems:()=>assert.fail('unexpected media mutation'),
    setCurrentFolderKey:()=>assert.fail('unexpected navigation mutation'),
    closeFolderActionAfterSuccess:()=>trace.push('close'),
    flashGalleryMessage:message=>trace.push(message),
    loadPrivateData:async()=>{trace.push('refresh');},loadTrashItems:async()=>assert.fail('unexpected trash refresh'),
  });
  return {action,trace,version,calls,original,sibling,child,get folders(){return folders;}};
}
test('rename keeps original optimistic presentation, server acknowledgement and zero extra reads',async()=>{
  const previous=globalThis.fetch,s=folderScenario({rename:'  New album  '});
  const confirmed={...s.original,name:'Canonical'};
  try {
    globalThis.fetch=async(...args)=>{s.calls.push(args);s.trace.push('request');return response({folder:confirmed});};
    await s.action.renameFolderAction();
    assert.deepEqual(s.trace,[['folders','New album',null,10],'close','Guardando nombre…','request',['folders','Canonical',null,10],'Nombre actualizado.']);
    assertPost(s.calls[0],'/api/folders/update',{key:'a',name:'New album'});
    assert.equal(s.calls.length,1);
    assert.equal(s.folders[1],s.sibling);assert.equal(s.folders[2],s.child);
  } finally {globalThis.fetch=previous;}
});
test('moving by drag or action sheet uses shared update and preserves guard, close and refresh order',async()=>{
  const previous=globalThis.fetch;
  try {
    for(const via of ['drag','sheet']){
      const s=folderScenario(),confirmed={...s.original,parentKey:'b',sortOrder:0,manualParent:true};
      globalThis.fetch=async(...args)=>{s.calls.push(args);s.trace.push('request');return response({folder:confirmed});};
      if(via==='drag') await s.action.moveFolderByKey('a','b',()=>s.trace.push('close'));
      else await s.action.moveFolderAction('b');
      assert.deepEqual(s.trace,[['folders','Original','b',11],'close','Moviendo álbum…','request',['folders','Original','b',11],'Álbum movido.','refresh']);
      assertPost(s.calls[0],'/api/folders/update',{key:'a',parentKey:'b'});assert.equal(s.calls.length,1);
      assert.deepEqual(s.folders[0],confirmed);assert.equal(s.folders[1],s.sibling);assert.equal(s.folders[2],s.child);
    }
  } finally {globalThis.fetch=previous;}
});
test('both update variants roll back exactly once and preserve their own error messages',async()=>{
  const previous=globalThis.fetch;
  try {
    for(const mode of ['rename','move']){
      const s=folderScenario();
      globalThis.fetch=async(...args)=>{s.calls.push(args);s.trace.push('request');return new Response('bad json',{status:502});};
      if(mode==='rename') await s.action.renameFolderAction();
      else await s.action.moveFolderAction('b');
      assert.equal(s.folders[0],s.original);
      assert.equal(s.folders[1],s.sibling);
      assert.equal(s.calls.length,1);
      assert.equal(s.trace.filter(x=>x==='refresh').length,1);
      assert.equal(s.trace.at(-2),mode==='rename'?'No se pudo actualizar el álbum.':'No se pudo mover el álbum.');
      assert.equal(s.trace.at(-1),'refresh');
      assert.equal(s.version.current,mode==='rename'?10:11);
    }
  } finally {globalThis.fetch=previous;}
});
test('empty name, offline authorization denial and invalid nesting never request a mutation',async()=>{
  const previous=globalThis.fetch;
  try {
    globalThis.fetch=async()=>assert.fail('invalid operation attempted a request');
    const empty=folderScenario({rename:'  '});
    await empty.action.renameFolderAction();
    assert.deepEqual(empty.trace,['Escribe un nombre para el álbum.']);
    const denied=folderScenario({deny:true});
    await denied.action.renameFolderAction();await denied.action.moveFolderAction('b');
    assert.deepEqual(denied.trace,[]);
    const invalid=folderScenario();
    for(const destination of ['a','c',null,'missing']) await invalid.action.moveFolderAction(destination);
    assert.deepEqual(invalid.trace,[]);assert.equal(invalid.version.current,10);
  } finally {globalThis.fetch=previous;}
});
