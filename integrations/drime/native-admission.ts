/** Reversible server-side pilot. Only tested release steps are allowed.
 * Invalid configuration fails back to the proven 128 MiB ceiling.
 * Existing journals are handled by the caller, not denied by this policy. */
const MiB=1024*1024;
export function nativeDrimeAdmissionLimit(config:string|undefined):number{
  return config==='20000mb'?20_000_000_000:config==='4096'?4096*MiB:config==='512'?512*MiB:config==='256'?256*MiB:128*MiB;
}
export function nativeDrimeAllowsNew(enabled:string|undefined,config:string|undefined,size:number):boolean{
  return enabled==='1'&&Number.isSafeInteger(size)&&size>0&&size<=nativeDrimeAdmissionLimit(config);
}
