import { hasValidDrimeQuotaBytes, type DrimeQuota } from '../../services/drime-types';

export type StorageTotals={usedBytes:number;connectedBytes:number;availableBytes:number};

/** Connected quota and upload authorization are independent facts. Never
 * exclude a known capacity because of a write flag, or report a partial
 * provider snapshot as the complete cloud. All arithmetic stays in bytes. */
export function unifiedStorage(google:StorageTotals,drime:DrimeQuota|null){
  const connected=drime?.connected===true&&hasValidDrimeQuotaBytes(drime)?drime:null;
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
