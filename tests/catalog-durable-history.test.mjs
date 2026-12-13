import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const source=readFileSync(new URL('../worker/catalog-durable-history.ts',import.meta.url),'utf8');
const {HISTORY_LIMITS,emptyHistory,parseHistory,appendHistory,blockHistory,resetHistoryAfterRecovery,collectHistory}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));
const change=(key='photo')=>({media:[key],accounts:[]});
const restart=value=>JSON.parse(JSON.stringify(value));

test('CAT02B durable history survives serialization and 800 commits, no time expiry',()=>{
 let h=emptyHistory('r0');
 for(let i=0;i<800;i++)h=appendHistory(h,'r'+i,'r'+(i+1),change('photo-'+(i%64)));
 h=restart(h);assert.equal(h.edges.length,800);assert.equal(h.head,'r800');
 assert.equal(collectHistory(h,'r0','r800').media.length,64);
 assert.equal(collectHistory(h,'r700','r800').media.length,64);
 assert.equal(collectHistory(h,'r0','r799'),null);
 assert.equal(collectHistory(h,'r800','r800'),null);
 assert.equal(collectHistory(h,'unknown','r800'),null);
 assert.ok(new TextEncoder().encode(JSON.stringify(h)).length<=HISTORY_LIMITS.serializedBytes);
});

test('CAT02B capacity prunes complete edges, not individual keys; oversized delta fails closed',()=>{
 let h=emptyHistory('r0');
 for(let i=0;i<1100;i++)h=appendHistory(h,'r'+i,'r'+(i+1),change('p'));
 assert.equal(h.edges.length,1024);assert.equal(collectHistory(h,'r0','r1100'),null);
 assert.deepEqual(collectHistory(h,'r76','r1100'),change('p'));
 let large=emptyHistory('v0');
 for(let i=0;i<400;i++)large=appendHistory(large,'v'+i,'v'+(i+1),change('é'.repeat(1000)+i));
 assert.ok(new TextEncoder().encode(JSON.stringify(large)).length<=HISTORY_LIMITS.serializedBytes);
 assert.ok(large.edges.length<400);assert.equal(collectHistory(large,'v0','v400'),null);
 let distinct=emptyHistory('d0');
 for(let i=0;i<129;i++)distinct=appendHistory(distinct,'d'+i,'d'+(i+1),change('p'+i));
 assert.equal(collectHistory(distinct,'d0','d129'),null);
 assert.equal(collectHistory(distinct,'d1','d129').media.length,128);
});

test('CAT02B rejects broken, malformed, unknown and mismatched histories',()=>{
 const h=appendHistory(appendHistory(emptyHistory('a'),'a','b',change()),'b','c',change('next'));
 for(const bad of [null,{}, {...h,version:2},{...h,head:'wrong'},{...h,blocked:true},{...h,extra:'private'},{...h,edges:[h.edges[1],h.edges[0]]},{...h,edges:[{...h.edges[0],to:'wrong'},h.edges[1]]},{...h,edges:[{...h.edges[0],media:['x','x']},h.edges[1]]},{...h,edges:[{...h.edges[0],extra:'private'},h.edges[1]]}]){
  assert.equal(parseHistory(bad,'c'),null);assert.equal(collectHistory(bad,'a','c'),null);
 }
 assert.equal(appendHistory(h,'untracked','new',change()).edges.length,0);
 assert.equal(appendHistory(null,'old','new',change()).edges.length,0);
 assert.equal(appendHistory(h,'c','d',change('x'.repeat(1025))).edges.length,0);
 assert.equal(appendHistory(h,'c','a',change()).edges.length,0);
 assert.throws(()=>appendHistory(h,'c','c',change()),/invalid_catalog_history_transition/);
});

test('CAT02B durable block survives restart and tracked commits cannot remove it',()=>{
 const blocked=restart(blockHistory('r1'));
 const h=appendHistory(blocked,'r1','r2',change());
 assert.equal(h.blocked,true);assert.equal(collectHistory(h,'r1','r2'),null);
 const mismatched=appendHistory(blocked,'legacy-write','r2',change());
 assert.equal(mismatched.blocked,true);assert.equal(collectHistory(mismatched,'legacy-write','r2'),null);
 const malformed=appendHistory({...blocked,version:99},'r1','r2',change());assert.equal(malformed.blocked,true);
 assert.throws(()=>resetHistoryAfterRecovery('r2','r2'),/requires_new_revision/);
 const reset=resetHistoryAfterRecovery('r2','r3');
 const next=appendHistory(reset,'r3','r4',change());
 assert.equal(collectHistory(next,'r2','r4'),null);
 assert.deepEqual(collectHistory(next,'r3','r4'),change());
});

test('CAT02B simulated atomic commit rollback preserves metadata, head and history together',()=>{
 let disk={revision:'r0',rows:{},history:emptyHistory('r0')};
 function commit(to,id,fail){
  const tx=restart(disk);tx.rows[id]={key:id};tx.history=appendHistory(tx.history,tx.revision,to,change(id));tx.revision=to;
  if(fail)throw Error('rollback');
  disk=restart(tx);
 }
 commit('r1','one',false);const before=restart(disk);
 assert.throws(()=>commit('r2','two',true),/rollback/);assert.deepEqual(disk,before);
 commit('r2','two',false);assert.deepEqual(collectHistory(disk.history,'r0',disk.revision),{media:['one','two'],accounts:[]});
 // Old writer advances revision without history. Never bridge that gap.
 disk.revision='legacy-write';assert.equal(collectHistory(disk.history,'r0',disk.revision),null);
 commit('r3','three',false);assert.equal(disk.history.edges.length,0);
 assert.equal(collectHistory(disk.history,'legacy-write','r3'),null);
});
