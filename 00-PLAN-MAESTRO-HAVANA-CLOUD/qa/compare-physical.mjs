// HAVANA CLOUD G: offline comparison of explicitly recorded physical observations.
// No app imports, network, provider access or storage mutation. Input is a JSON array.
// The caller is responsible for truthful evidence and consistent fixture/condition labels.
import { readFileSync } from 'node:fs';
function comparePhysical(rows,minPairs=5){
 const ops=new Set(['catalog','thumbnail','photo-open','photo-next','video-start','video-seek','upload','recovery','offline','sync']);
 const integrityOps=new Set(['upload','recovery','offline','sync']);
 const groups=new Map();
 const fail=(i,why)=>{throw new Error(`row ${i+1}: ${why}`)};
 if(!Array.isArray(rows)||!rows.length)throw new Error('No observations supplied');
 if(!Number.isSafeInteger(minPairs)||minPairs<5)throw new Error('Minimum five paired observations required');
 const textFields=['build','backend','bridge','device','network','cache','operation','fixture','trial'];
 for(const [i,r] of rows.entries()){
  if(!r||typeof r!=='object'||!['google','drime'].includes(r.provider)||r.evidence!=='physical')fail(i,'physical provider observation required');
  for(const k of textFields)if(typeof r[k]!=='string'||!r[k].trim()||r[k].length>128)fail(i,`invalid ${k}`);
  if(!ops.has(r.operation)||!['cold','warm','na'].includes(r.cache)||!['ok','error','aborted'].includes(r.outcome))fail(i,'invalid operation, cache or outcome');
  if(!Number.isFinite(r.ms)||r.ms<0)fail(i,'invalid duration');
  if(typeof r.fixtureSha256!=='string'||! /^[a-f0-9]{64}$/.test(r.fixtureSha256)||!Number.isSafeInteger(r.fixtureBytes)||r.fixtureBytes<=0)fail(i,'invalid fixture identity');
  if(r.outcome==='ok'&&integrityOps.has(r.operation)&&(!Number.isSafeInteger(r.confirmedBytes)||r.confirmedBytes!==r.fixtureBytes||typeof r.digestVerified!=='boolean'||typeof r.duplicate!=='boolean'))fail(i,'missing integrity evidence');
  if(['thumbnail','photo-open','photo-next','video-start','video-seek'].includes(r.operation)&&typeof r.blackScreen!=='boolean')fail(i,'missing black-screen observation');
  const keys=textFields.filter(k=>k!=='trial').map(k=>r[k]).concat(r.fixtureBytes);
  const key=JSON.stringify(keys);
  let g=groups.get(key);if(!g){g={condition:Object.fromEntries(textFields.filter(k=>k!=='trial').map(k=>[k,r[k]])),bytes:r.fixtureBytes,trials:new Map()};groups.set(key,g);}
  let t=g.trials.get(r.trial);if(!t){t={};g.trials.set(r.trial,t);}
  if(t[r.provider])fail(i,'duplicate provider observation for same trial');
  const counterpart=t[r.provider==='google'?'drime':'google'];
  if(counterpart&&counterpart.fixtureSha256!==r.fixtureSha256)fail(i,'paired providers must use identical fixture bytes');
  t[r.provider]=r;
 }
 const pct=(v,p)=>{const a=v.slice().sort((a,b)=>a-b);return a.length?a[Math.ceil(p*a.length)-1]:null};
 return [...groups.values()].map(g=>{
  const both=[...g.trials.values()].filter(t=>t.google&&t.drime);
  const success=both.filter(t=>t.google.outcome==='ok'&&t.drime.outcome==='ok');
  const stats=Object.fromEntries(['google','drime'].map(p=>{const a=success.map(t=>t[p].ms);const all=[...g.trials.values()].map(t=>t[p]).filter(Boolean);return [p,{n:a.length,p50:pct(a,.5),p95:pct(a,.95),errors:all.filter(r=>r.outcome==='error').length,aborted:all.filter(r=>r.outcome==='aborted').length,integrityFailures:all.filter(r=>r.outcome==='ok'&&integrityOps.has(r.operation)&&(!r.digestVerified||r.duplicate)).length,blackScreens:all.filter(r=>r.blackScreen===true).length}]}));
  const incomplete=g.trials.size-both.length;
  const unsafe=Object.values(stats).some(s=>s.errors||s.aborted||s.integrityFailures||s.blackScreens);
  const comparable=incomplete===0&&success.length>=minPairs;
  return {condition:g.condition,fixtureBytes:g.bytes,paired:both.length,successfulPairs:success.length,incomplete,stats,result:unsafe?'FAIL':!comparable?'INSUFFICIENT':stats.drime.p95<=stats.google.p95?'DRIME_MEETS_P95':'DRIME_SLOWER_P95'};
 });
}
if(process.argv.length!==3)throw Error('Usage: node compare-physical.mjs observations.json');
console.log(JSON.stringify(comparePhysical(JSON.parse(readFileSync(process.argv[2],'utf8'))),null,2));
