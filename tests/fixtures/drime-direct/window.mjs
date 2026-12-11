// Laboratory-only bounded scheduler; not a production transport.
// A durable intent must be recorded before a PUT. Lost responses never trigger
// an automatic replay or fallback to another provider.
import { MiB, partLength, confirmRemotePart } from './contract.mjs';
import { requireValue, integer } from '../../../integrations/drime/transport-validation.mjs';
export function windowCapacity(g,desired=2,budget=128*MiB){
  requireValue(integer(desired)&&desired<=4&&integer(budget)&&budget>=g.partBytes,'invalid_window');
  return Math.min(desired,Math.floor(budget/g.partBytes),8);
}
export async function runWindow({g,parts,desired=2,budget=128*MiB,issue,read,put,persist,listRemote,clock=()=>Date.now()}){
  const capacity=windowCapacity(g,desired,budget);
  requireValue(Array.isArray(parts)&&parts.length>0&&parts.length<=capacity&&new Set(parts).size===parts.length,'invalid_window');
  for(const n of parts)partLength(g,n);
  // issue is an injected server-side grant operation, returning already validated grants.
  const grants=await issue(parts);
  requireValue(Array.isArray(grants)&&grants.length===parts.length&&new Set(grants.map(x=>x.partNumber)).size===parts.length&&grants.every(x=>parts.includes(x.partNumber)&&x.expectedBytes===partLength(g,x.partNumber)),'invalid_grants');
  const provisional=await Promise.all(grants.map(async grant=>{
    const n=grant.partNumber;
    if(grant.expiresAt<=clock()+30_000)return {partNumber:n,state:'renewable'};
    // Persist only non-secret metadata, never the signed URL.
    await persist({partNumber:n,state:'intent',expiresAt:grant.expiresAt});
    let bytes;
    try{bytes=await read(n);}
    catch{await persist({partNumber:n,state:'not_sent'});return {partNumber:n,state:'not_sent'};}
    if(!(bytes instanceof Uint8Array)||bytes.length!==grant.expectedBytes){
      await persist({partNumber:n,state:'not_sent'});return {partNumber:n,state:'not_sent'};
    }
    if(grant.expiresAt<=clock()+30_000){
      await persist({partNumber:n,state:'not_sent'});return {partNumber:n,state:'renewable'};
    }
    try{
      const receipt=await put(grant,bytes);
      // A failure persisting the receipt leaves the previous intent intact.
      await persist({partNumber:n,state:'provisional',receipt});
      return {partNumber:n,state:'provisional',receipt};
    }catch{
      await persist({partNumber:n,state:'uncertain'});
      return {partNumber:n,state:'uncertain'};
    }
  }));
  if(!provisional.some(x=>x.state==='provisional'))return provisional;
  let remote;
  try{remote=await listRemote();}
  catch{return provisional;}
  // Duplicate/invalid provider entries are ambiguous, not evidence.
  if(!Array.isArray(remote)||new Set(remote.map(x=>x.PartNumber)).size!==remote.length)return provisional;
  return Promise.all(provisional.map(async x=>{
    if(x.state!=='provisional')return x;
    let receipt;
    try{receipt=confirmRemotePart(g,x.receipt,remote.find(p=>p.PartNumber===x.partNumber));}
    catch{return x;}
    await persist({partNumber:x.partNumber,state:'confirmed',receipt});
    return {partNumber:x.partNumber,state:'confirmed',receipt};
  }));
}
