// Drime's space-usage "available" field is the quota ceiling, not remaining
// bytes (Rclone About uses Available - Used). Over-quota accounts have zero free.
export function normalizeDrimeQuota(data) {
  const bytes=value=>{
    if(typeof value==='string'&&/^\d{1,16}$/.test(value))value=Number(value);
    return Number.isSafeInteger(value)&&value>=0?value:null;
  };
  const usedBytes=bytes(data?.used),totalBytes=bytes(data?.available);
  return usedBytes===null||totalBytes===null?null:{connected:true,usedBytes,totalBytes,availableBytes:Math.max(0,totalBytes-usedBytes)};
}
