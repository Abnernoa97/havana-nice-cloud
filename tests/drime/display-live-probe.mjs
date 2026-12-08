import test from 'node:test';
import assert from 'node:assert/strict';
import {runDisplayLiveProbe} from '../../integrations/drime/display-probe.mjs';
function fixture({missing=false,lost=false}={}){
 const entries=new Map(),calls=[];
 let n=0;
 const t={
  async uploadSmall(file,bytes){const id=String(++n);calls.push('upload:'+id);if(lost&&id==='2')throw Error('lost');const e={remoteId:id,remoteHash:'h'+id,name:file.name,size:bytes.length};entries.set(id,e);return e;},
  async verifyCatalogEntry(e){assert.deepEqual(entries.get(e.remoteId),e);return {name:e.name,type:'image',public:false};},
  async verifyContent(e){assert.equal(e.remoteId,'1');return {verified:true};},
  async verifyDisplayReceipt(p,d){assert.equal(p.remoteId,'1');assert.equal(d.remoteId,'2');return {verified:true};},
  async findDisplayReceipt(p,i,report){calls.push('search');assert.equal(p.remoteId,'1');report(missing?'name_not_found':'verified');return missing?null:entries.get('2');},
  async deleteDisplayEntry(p,d){assert.equal(p.remoteId,'1');assert.equal(d.remoteId,'2');calls.push('delete:2');entries.delete('2');return {deleted:true};},
  async deleteVerifiedEntry(p){assert.equal(p.remoteId,'1');calls.push('delete:1');entries.delete('1');return {deleted:true};},
 };
 return {t,calls,entries};
}
test('opt-in live QA contract writes only two synthetic files, searches once and cleans derivative before parent',async()=>{
 const {t,calls,entries}=fixture();
 const r=await runDisplayLiveProbe(t);
 assert.equal(r.ok,true);assert.equal(r.searchReason,'verified');assert.equal(entries.size,0);assert.deepEqual(calls,['upload:1','upload:2','search','delete:2','delete:1']);
});
test('opt-in live QA reports lookup failure and cleans positively identified fixtures only',async()=>{
 const {t,calls,entries}=fixture({missing:true});
 const r=await runDisplayLiveProbe(t);
 assert.equal(r.ok,false);assert.equal(r.searchReason,'name_not_found');assert.equal(r.searchVerified,false);assert.equal(r.cleaned,true);assert.equal(entries.size,0);assert.deepEqual(calls,['upload:1','upload:2','search','delete:2','delete:1']);
});
test('opt-in live QA never repeats ambiguous mutation or deletes synthetic parent while derivative is unknown',async()=>{
 const {t,calls,entries}=fixture({lost:true});
 const r=await runDisplayLiveProbe(t);
 assert.equal(r.ok,false);assert.equal(r.cleaned,false);assert.deepEqual(calls,['upload:1','upload:2']);assert.equal(entries.size,1);
});

test('existing authenticated testStorage alone invokes the shared HD smoke and reports real result without changing personal gates',async()=>{
 const {readFileSync}=await import('node:fs');
 const worker=readFileSync('integrations/drime/worker.mjs','utf8');
 const wrapper=worker.slice(worker.indexOf('async testStorage()'),worker.indexOf('async testTransfer()'));
 assert.match(wrapper,/if\(displayDiagnosticBusy\)return/);
 assert.match(wrapper,/if\(!result.ok\|\|!readyCleaned\)/);
 assert.match(wrapper,/await runDisplayLiveProbe\(new DrimeTransport/);
 assert.match(wrapper,/ok:hd.ok===true/);
 assert.match(wrapper,/finally\{displayDiagnosticBusy=false;\}/);
 assert.equal((worker.match(/await runDisplayLiveProbe\(/g)||[]).length,1);
 const ui=readFileSync('src/features/drime/DrimeAccountRow.tsx','utf8');
 assert.doesNotMatch(ui,/!quota.writeReady && <button/);
 const cli=readFileSync('scripts/drime-display-live-qa.mjs','utf8');
 assert.match(cli,/from '\.\.\/integrations\/drime\/display-probe.mjs'/);
});

test('live QA reports only allowlisted recovery evidence categories',async()=>{
 for(const category of ['model_deletion_state','deletion_evidence_missing','model_parent','parent_deletion_state','private-file-name.jpg']){
  const {t,entries}=fixture();
  t.findDisplayReceipt=async(p,i,report)=>{report(category);return null;};
  const result=await runDisplayLiveProbe(t);
  assert.equal(result.ok,false);assert.equal(result.cleaned,true);assert.equal(entries.size,0);
  assert.equal(result.searchReason,category==='private-file-name.jpg'?'unknown':category);
 }
});
