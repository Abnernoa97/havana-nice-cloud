// Opt-in private C13 smoke. No public route or automatic run.
import {pathToFileURL} from 'node:url';
import {DrimeTransport} from '../integrations/drime/transport.mjs';
import {runDisplayLiveProbe} from '../integrations/drime/display-probe.mjs';
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const token=process.env.DRIME_API_TOKEN?.trim();
 if(process.env.HAVANA_DRIME_LIVE_QA!=='1'||!token){
  console.log('DRIME C13 LIVE QA: BLOCKED (explicit opt-in and private environment credential required)');
  process.exitCode=2;
 }else{
  const result=await runDisplayLiveProbe(new DrimeTransport(token));
  console.log('DRIME C13 LIVE QA: '+JSON.stringify(result));
  if(!result.ok)process.exitCode=1;
 }
}
