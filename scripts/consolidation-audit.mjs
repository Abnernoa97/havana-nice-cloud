// Read-only hardening inventory. No credentials, device data or network.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import assert from 'node:assert/strict';
const files=execFileSync('git',['ls-files','--','src','worker','integrations','android','tests/fixtures/opfs'],{encoding:'utf8'}).trim().split(/\r?\n/);
// Native inventory projection and sync admission add one bounded source path.
const baseline={'worker/index.ts':256643,'src/app/App.tsx':198342,'src/features/offline/engine.ts':47600,'integrations/drime/transport.mjs':39998,'src/features/viewer/ViewerPhotoSurface.tsx':38355};
const central=Object.entries(baseline).map(([path,max])=>({path,bytes:statSync(path).size,baseline:max}));
for(const row of central) assert.ok(row.bytes<=row.baseline,'Central file grew: '+row.path);
const candidates=['src/features/books/page-flip.d.ts','tests/fixtures/opfs/opfs-diagnostics.ts','tests/fixtures/opfs/video-budget.ts','tests/fixtures/opfs/video-record.ts'];
const classified=candidates.map(path=>{
  assert.ok(files.includes(path),'Protected type or test fixture missing: '+path);
  return {path,role:path.endsWith('.d.ts')?'ambient TypeScript declaration':'isolated OPFS regression contract'};
});
const cfg=readFileSync('wrangler.jsonc','utf8');
assert.match(cfg,/"DRIME_NATIVE_PILOT_MIB":\s*"4096"/,'20 GB requires physical acceptance, not automatic promotion');
const candidate=JSON.parse(readFileSync('releases/android-hardening-candidate.json','utf8'));
assert.equal(candidate.productionReleaseApproved,false);
console.log(JSON.stringify({central,classified,productionCap:4294967296,candidateOnly:true},null,2));
