// Decide when a costly FULL Google Drive reconciliation is justified.
// The server's lastSyncAt is shared across devices; localStorage is only a
// per-device fallback. Never delay an explicit/manual sync.
export const AUTO_DRIVE_FULL_SYNC_COOLDOWN_MS = 4 * 60 * 60_000;
export const AUTO_DRIVE_INTERACTION_IDLE_MS = 2 * 60_000;

export type AutoDriveAccountStatus = {
  id: string;
  fullDriveAccess?: boolean | null;
  lastSyncAt?: string | null;
};

// Shared by the client scheduler and the server's fresh account check.
export function isRecentDriveFullSync(lastSyncAt: string | null | undefined, now: number): boolean {
  if (!lastSyncAt) return false;
  const age = now - Date.parse(lastSyncAt);
  return Number.isFinite(age) && age >= 0 && age < AUTO_DRIVE_FULL_SYNC_COOLDOWN_MS;
}

export function dueAutoDriveAccounts(
  accounts: readonly AutoDriveAccountStatus[],
  now: number,
  lastLocalFullSync: number,
  lastUserInteraction: number,
): string[] {
  if (now - lastUserInteraction < AUTO_DRIVE_INTERACTION_IDLE_MS) return [];
  const localAge = now - lastLocalFullSync;
  if (lastLocalFullSync > 0 && localAge >= 0 && localAge < AUTO_DRIVE_FULL_SYNC_COOLDOWN_MS) return [];

  return accounts.filter(account => {
    if (!account.fullDriveAccess || !account.lastSyncAt) return false;
    // Invalid or future timestamps never suppress a safety scan.
    return !isRecentDriveFullSync(account.lastSyncAt, now);
  }).map(account => account.id);
}


/** SQL07E1: one in-flight baseline per exact eligible account set. No disk
 * cache. A scope change or logout invalidates the previous result; ordinary
 * React effect resubscriptions do not. A failed request remains retryable. */
export function driveBaselineScope(accounts:readonly AutoDriveAccountStatus[]):string{
 const ids=[...new Set(accounts.filter(a=>a.fullDriveAccess&&a.lastSyncAt).map(a=>a.id))].sort();
 return ids.length?JSON.stringify(ids):'';
}
export interface DriveBaselineEntry {scope:string;ready:boolean;pending:Promise<void>|null}
export function ensureDriveBaseline(
 owner:{current:DriveBaselineEntry|null},scope:string,request:()=>Promise<boolean>,
):Promise<void>{
 if(!scope)return Promise.resolve();
 if(owner.current?.scope!==scope)owner.current={scope,ready:false,pending:null};
 const entry=owner.current;
 if(entry.ready)return Promise.resolve();
 if(entry.pending)return entry.pending;
 const task=Promise.resolve().then(request).then(ok=>{if(ok&&owner.current===entry)entry.ready=true;})
  .catch(()=>undefined).finally(()=>{if(owner.current===entry)entry.pending=null;});
 entry.pending=task;
 return task;
}
