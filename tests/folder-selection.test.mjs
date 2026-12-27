import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {stripTypeScriptTypes} from 'node:module';
const source=readFileSync(new URL('../src/features/gallery/folder-selection.ts',import.meta.url),'utf8');
const {canMoveSelectedFolder,parentFolderScope,isFolderCenter}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
const folders=[{key:'A',parentKey:null},{key:'B',parentKey:'A'},{key:'C',parentKey:'B'},{key:'D',parentKey:null}];
test('folder move rejects identity, descendant, no-op and unknown targets',()=>{
  for(const target of ['A','B','C',null,'missing']) assert.equal(canMoveSelectedFolder(folders,'A',target),false);
  assert.equal(canMoveSelectedFolder(folders,'A','D'),true);
  assert.equal(canMoveSelectedFolder(folders,'C',null),true);
  assert.equal(canMoveSelectedFolder(folders,'C','A'),true);
});
test('parent traversal reaches root without mutating records',()=>{
  assert.equal(parentFolderScope(folders,'C'),'B');
  assert.equal(parentFolderScope(folders,'B'),'A');
  assert.equal(parentFolderScope(folders,'A'),null);
  assert.equal(parentFolderScope(folders,null),undefined);
  assert.equal(folders[2].parentKey,'B');
});
test('center and edge drops are distinct',()=>{
  const rect={left:10,top:10,width:100,height:100};
  assert.equal(isFolderCenter(rect,60,60),true);
  assert.equal(isFolderCenter(rect,15,60),false);
  assert.equal(isFolderCenter(rect,60,15),false);
});
