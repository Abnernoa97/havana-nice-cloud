/** Sample first, last and every sixteenth part. No persistent state,
 * additional requests, identities, file data or raw provider errors. */
export async function observeDrimePart(part,count,bytes,operation,{clock=()=>Date.now(),emit=record=>console.info('DRIME_PART_TIMING',JSON.stringify(record))}={}){
  const sampled=part===1||part===count||part%16===0;
  const started=clock();
  let signedAt=null;
  let outcome='failed';
  try{
    const result=await operation({signed:()=>{signedAt=clock();}});
    outcome='confirmed';
    return result;
  }finally{
    if(sampled){
      try{
        const end=clock();
        emit({bytes,signMs:signedAt===null?null:Math.max(0,signedAt-started),
          putMs:signedAt===null?null:Math.max(0,end-signedAt),totalMs:Math.max(0,end-started),outcome});
      }catch{/* telemetry must never change the transfer result */}
    }
  }
}
