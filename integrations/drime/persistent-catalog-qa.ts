import type {PrivateIndexBucket} from './persistent-read-index';
type QaBucket=PrivateIndexBucket&{delete(key:string):Promise<void>};
export function supportsDrimeCasQa(bucket:PrivateIndexBucket):bucket is QaBucket{
 return typeof (bucket as Partial<QaBucket>).delete==='function';
}
// Explicit manual QA only. No canonical keys, provider calls or SQL.
// The generated namespace cannot overlap the live index/catalog.
export async function testDrimeR2Cas(bucket:QaBucket){
 const key='qa/cas/'+crypto.randomUUID();
 const flags={created:false,duplicateRejected:false,etagQuoted:false,oneWinner:false,staleRejected:false,integrity:false,cleaned:false};
 let attempted=false;
 const options=(h:Record<string,string>)=>({onlyIf:new Headers(h),httpMetadata:{contentType:'application/json',cacheControl:'private, no-store'}});
 try{
  if(await bucket.get(key))throw Error('qa_key_collision');
  attempted=true;
  flags.created=await bucket.put(key,'initial',options({'if-none-match':'*'}))!==null;
  if(!flags.created)throw Error('qa_create_failed');
  flags.duplicateRejected=await bucket.put(key,'duplicate',options({'if-none-match':'*'}))===null;
  const before=await bucket.get(key);
  if(!before||await before.text()!=='initial')throw Error('qa_initial_mismatch');
  flags.etagQuoted=/^"[^"\r\n]+"$/.test(before.httpEtag);
  if(!flags.etagQuoted)throw Error('qa_etag');
  const winners=await Promise.all([bucket.put(key,'winner-a',options({'if-match':before.httpEtag})),bucket.put(key,'winner-b',options({'if-match':before.httpEtag}))]);
  flags.oneWinner=winners.filter(x=>x!==null).length===1;
  flags.staleRejected=await bucket.put(key,'stale',options({'if-match':before.httpEtag}))===null;
  const final=await bucket.get(key);
  flags.integrity=flags.oneWinner&&!!final&&await final.text()===(winners[0]!==null?'winner-a':'winner-b');
 }catch{/* Only boolean evidence, no internal identifiers or credentials. */}
 finally{
  if(attempted){try{await bucket.delete(key);flags.cleaned=await bucket.get(key)===null;}catch{/* report failed cleanup */}}
 }
 return {ok:Object.values(flags).every(Boolean),...flags};
}
