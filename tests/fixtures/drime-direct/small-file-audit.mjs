import { readWorkerImplementation } from '../../helpers/worker-source.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {directGeometry} from '../../../integrations/drime/direct/authorization.mjs';
import {metadata} from '../../../integrations/drime/transport-validation.mjs';
const read=p=>readFileSync(p,'utf8'), MiB=1024*1024, root='android/app/src/main/java/com/havananice/cloud/';
const moduleUrl=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const coord=moduleUrl(stripTypeScriptTypes(read('integrations/drime/coordinator.ts'),{mode:'strip'}));
const {validDirectNewGeometry,validDirectPilotGeometry}=await import(moduleUrl(stripTypeScriptTypes(read('integrations/drime/upload-admission.ts'),{mode:'strip'}).replace("'./coordinator'","'"+coord+"'")));
const native=read(root+'providers/drime/direct/NativeDrimeDirectUpload.kt');
const geometry=read(root+'providers/drime/direct/NativeDrimeDirectTransport.kt');
const legacy=read(root+'providers/drime/NativeDrimeUpload.kt');
const worker=readWorkerImplementation();
assert.match(native,/item\.size in NativeDrimePolicy\.PART_BYTES\.toLong\(\)\.\.minOf/);
assert.match(native,/if \(size >= 64L\*1024\*1024\) 64L\*1024\*1024 else NativeDrimePolicy\.PART_BYTES\.toLong\(\)/);
assert.match(geometry,/require\(size in 5L \* MIB\.\.20_000_000_000L\)/);
assert.match(legacy,/if \(original\.drimeDirectV2\) return direct\.upload/);
assert.match(worker,/validDirectPilotGeometry\(spec\.size,DRIME_PART_BYTES\)/);
assert.match(read('integrations/drime/worker.mjs'),/async directV2Start/);
assert.match(read('integrations/drime/transport.mjs'),/m\.size<PART_BYTES/);
for(const [label,size] of [['100KiB',100*1024],['1MiB',MiB],['4.7MiB',Math.floor(4.7*MiB)],['5MiB',5*MiB],['6MiB',6*MiB],['64MiB',64*MiB]]){
 const part=size>=64*MiB?64*MiB:5*MiB;
 const expected=size>=5*MiB;
 assert.equal(validDirectNewGeometry(size,part),expected);
 assert.equal(validDirectPilotGeometry(size,part),expected);
 let providerGeometry=false;
 try{const g=directGeometry(size,part);providerGeometry=true;assert.equal(g.count,Math.ceil(size/part));}catch(e){assert.equal(e.message,'invalid_direct_geometry');}
 assert.equal(providerGeometry,expected);
 assert.equal(metadata({name:'fixture.jpg',size,mime:'image/jpeg'}).size,size);
 console.log(JSON.stringify({stage:'baseline_geometry',label,bytes:size,partBytes:part,androidGuard:expected,serverAdmission:expected,providerAdapter:providerGeometry,metadata:true}));
}
assert.equal(validDirectNewGeometry(0,5*MiB),false);
console.log(JSON.stringify({stage:'baseline_result',pass:true,realServerFunctions:true,nativeSourceAssertions:true,liveProvider:false}));
