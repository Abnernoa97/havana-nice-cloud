// Creates a STRICT production-code-only patch and a reproducible audit manifest.
// No edits to main. No deployment. No credentials or private user data.
// Must be run from the GitHub Actions checkout with fetch-depth: 0.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';

const sh=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trimEnd();
const baseline=sh('rev-parse','origin/main');
const candidate=sh('rev-parse','HEAD');
const pin='9e22460751a4de7e3b85aca8096752e1372eb14d';
assert.equal(baseline,pin,'STOP: production main moved; re-audit before preparing release');
const release=['src/style.css','src/main.tsx','src/ai-similarity.worker.ts'];
const protectedPaths=['wrangler.jsonc','public/sw.js','worker/index.ts','package.json'];
const changed=sh('diff','--name-only','origin/main...HEAD').split('\n').filter(Boolean);
assert.ok(changed.length>0,'No changes to review');
for(const filename of changed){
  assert.ok(release.includes(filename)||filename.startsWith('00-PLAN-MAESTRO-HAVANA-CLOUD/')||filename==='.github/workflows/audit-oneui-css-validation.yml','Unreviewed change outside permitted audit scope: '+filename);
}
for(const filename of release)assert.ok(changed.includes(filename),'Expected release file not modified: '+filename);
for(const filename of protectedPaths)assert.equal(sh('diff','--name-only','origin/main...HEAD','--',filename),'','Critical asset/config file has changed: '+filename);
const current=await readFile('src/style.css','utf8');
const old=sh('show','origin/main:src/style.css')+'\n';
const cssRemoved=old.length-current.length;
assert.equal(cssRemoved,11705,'Unexpected CSS cleanup size; review before release');
const hashes={};
for(const file of release){
  const data=await readFile(file);
  hashes[file]=createHash('sha256').update(data).digest('hex');
}
const patch=execFileSync('git',['diff','--binary','--full-index','origin/main...HEAD','--',...release],{encoding:'utf8'});
assert.ok(patch.includes('diff --git a/src/style.css b/src/style.css'),'Missing CSS from patch');
for(const nonRelease of changed.filter(file=>!release.includes(file)))assert.ok(!patch.includes('diff --git a/'+nonRelease+' b/'+nonRelease),'QA file leaked into release patch');
const path='oneui-visual-evidence';
await mkdir(path,{recursive:true});
const manifest={
  purpose:'READ-ONLY preview: source-only release; not merged or deployed',
  baselineMain:baseline,
  candidateLab:candidate,
  allowedReleaseFiles:release,
  sha256:hashes,
  cssCharactersRemoved:cssRemoved,
  excludedLaboratoryFiles:changed.filter(file=>!release.includes(file)),
  unchangedProtectedFiles:protectedPaths,
  patchBytes:Buffer.byteLength(patch),
  changeApproval:false,
  cloudflareAutoBuildProtectionComplete:false,
  androidPhysicalAcceptance:false,
  cloudflareRollbackActuallyTested:false,
};
await writeFile(path+'/release-only.patch',patch);
await writeFile(path+'/release-candidate-manifest.json',JSON.stringify(manifest,null,2));
console.log(JSON.stringify({status:'PASS',baseline,lab:candidate,releaseOnly:release,excluded:manifest.excludedLaboratoryFiles.length,patchBytes:manifest.patchBytes,cssRemoved,productionTouched:false},null,2));
