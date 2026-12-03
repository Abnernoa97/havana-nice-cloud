import type { DrimeQuota } from '../../services/drime-types';

export type StorageTotals={usedBytes:number;connectedBytes:number;availableBytes:number};

/** Connected quota and upload authorization are independent facts. Never
 * exclude a known capacity because of a write flag, or report a partial
 * provider snapshot as the complete cloud. All arithmetic stays in bytes. */
export function unifiedStorage(google:StorageTotals,drime:DrimeQuota|null){
  const connected=drime?.connected===true&&Number.isSafeInteger(drime.totalBytes)&&
    Number.isSafeInteger(drime.usedBytes)&&Number.isSafeInteger(drime.availableBytes)&&
    drime.totalBytes>=0&&drime.usedBytes>=0&&
    drime.availableBytes===Math.max(0,drime.totalBytes-drime.usedBytes)?drime:null;
  return {
    connectedDrime:connected,
    complete:connected!==null,
    totals:connected?{
      connectedBytes:google.connectedBytes+connected.totalBytes,
      usedBytes:google.usedBytes+connected.usedBytes,
      availableBytes:google.availableBytes+connected.availableBytes,
    }:google,
  };
}
