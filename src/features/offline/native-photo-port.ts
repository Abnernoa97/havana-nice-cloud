import { browserLocalCachePorts, type LocalPhotoKind, type LocalPhotoRecord } from './cache';
import { limitedImageBlob } from './engine';
type Reply = { id: string; ok: boolean; mime?: string; data?: string; quota?: number; used?: number; reserved?: number; busy?: boolean; hours?: number; job?: string | null; state?: string; items?: unknown };
type Bridge = { postMessage(message: string): void; onmessage: ((event: MessageEvent<string>) => void) | null };
const limit = 1024 * 1024;
let active = false;
let blocked = false;
let repairsPaused = false;
let serial = 0;
let epoch = 0;
const pending = new Map<string, (reply: Reply | null) => void>();
function bridge(): Bridge | undefined {
  return typeof window === 'undefined' ? undefined :
    (window as Window & { HavanaNativePhotos?: Bridge }).HavanaNativePhotos;
}
function supportsRepair(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (window as Window & { HavanaNativeUploads?: { supportsNativePhotoRepair?: () => boolean } })
      .HavanaNativeUploads?.supportsNativePhotoRepair?.() === true;
  } catch { return false; }
}
function send(request: Record<string, unknown>, timeout: number): Promise<Reply | null> {
  const target = bridge();
  if (!target) return Promise.resolve(null);
  return new Promise(resolve => {
    const id = 'photo-' + (++serial);
    const finish = (reply: Reply | null) => { clearTimeout(timer); pending.delete(id); resolve(reply); };
    const timer = setTimeout(() => finish(null), timeout);
    pending.set(id, finish);
    target.onmessage = event => {
      try { const reply = JSON.parse(event.data) as Reply; pending.get(reply.id)?.(reply); } catch { /* miss */ }
    };
    try { target.postMessage(JSON.stringify({ ...request, id })); } catch { finish(null); }
  });
}
function identity(item: LocalPhotoRecord, kind: LocalPhotoKind, bytes: number) {
  return { accountId: item.accountId, key: item.key, revision: item.driveModifiedAt || item.uploadedAt || '1', kind, bytes };
}
async function readNativePhoto(item: LocalPhotoRecord, kind: LocalPhotoKind, bytes: number): Promise<Response | undefined> {
  if (!bridge() || blocked || active || bytes > limit || bytes < 1) return;
  active = true;
  const version = epoch;
  try {
    const reply = await send({op: 'read', ...identity(item, kind, bytes)}, 300);
    if (blocked || version !== epoch || !reply?.ok || !reply.data || reply.data.length > 1_400_000 || !reply.mime?.startsWith('image/')) return;
    const raw = atob(reply.data);
    if (raw.length !== bytes) return;
    const data = Uint8Array.from(raw, char => char.charCodeAt(0));
    return new Response(data, {headers: {'content-type': reply.mime, 'content-length': String(bytes)}});
  } catch { return; } finally { active = false; }
}
/** One bounded import owner for preparation and opportunistic reads. */
async function importNativePhoto(item: LocalPhotoRecord, kind: LocalPhotoKind,
    response: Response, bytes: number, current: () => boolean = () => true): Promise<boolean> {
  if (!bridge() || blocked || active || !current() || !response.ok || bytes > limit || bytes < 1) return false;
  if (!response.headers.get('content-type')?.toLowerCase().startsWith('image/')) return false;
  active = true;
  const version = epoch;
  try {
    const blob = await limitedImageBlob(response.clone(), bytes);
    if (blob.size !== bytes) return false;
    const data = new Uint8Array(await blob.arrayBuffer());
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
    const sha = Array.from(digest, byte => byte.toString(16).padStart(2,'0')).join('');
    let raw = '';
    for (let start=0; start<data.length; start+=8192) raw += String.fromCharCode(...data.subarray(start,start+8192));
    if (blocked || version !== epoch || !current()) return false;
    const request = {op:'import', ...identity(item,kind,bytes),mime:blob.type.toLowerCase(),sha,data:btoa(raw)};
    for (let attempt=0;attempt<3 && !blocked && version===epoch && current();attempt++) {
      const reply = await send(request,3000);
      if (!reply?.busy) return reply?.ok === true && !blocked && version === epoch && current();
      await new Promise<void>(resolve=>setTimeout(resolve,250));
    }
    return false;
  } catch { return false; } finally { active = false; }
}
function offerNativePhoto(item: LocalPhotoRecord, kind: LocalPhotoKind, response: Response, bytes: number): void {
  void importNativePhoto(item,kind,response,bytes);
}
export function supportsNativePhotoPreparation(): boolean {
  try {
    return Boolean(bridge()) && (window as Window & {HavanaNativeUploads?: {
      supportsNativePhotoPreparation?: () => boolean;
    }}).HavanaNativeUploads?.supportsNativePhotoPreparation?.() === true;
  } catch { return false; }
}
export async function beginNativePhotoPreparation(autoWifi: boolean, current: () => boolean): Promise<NativePhotoUsage | null> {
  if (!supportsNativePhotoPreparation() || !current()) return null;
  const version = epoch;
  // Only a new authorized sync-start acknowledgement can reopen the barrier.
  for(let attempt=0;attempt<3 && version===epoch && current();attempt++) {
    const reply = await send({op:'photo-sync-start',autoWifi},20000);
    if (version!==epoch || !current()) return null;
    if (!reply?.busy) {
      const usage = parseQuota(reply);
      if (usage) { blocked = false; repairsPaused = !autoWifi; }
      return usage;
    }
    await new Promise<void>(resolve=>setTimeout(resolve,250));
  }
  return null;
}
export type NativePhotoCandidate = {item:LocalPhotoRecord;kind:LocalPhotoKind;bytes:number};
export async function missingNativePhotos(candidates: NativePhotoCandidate[], current: () => boolean): Promise<number[] | null> {
  if (blocked || !current() || candidates.length<1 || candidates.length>32) return null;
  const version = epoch;
  for(let attempt=0;attempt<3 && !blocked && version===epoch && current();attempt++) {
    const reply = await send({op:'photo-sync-missing',items:candidates.map(x=>identity(x.item,x.kind,x.bytes))},10000);
    if (blocked || version!==epoch || !current()) return null;
    if (!reply?.busy) {
      if (!reply?.ok || !Array.isArray(reply.items) || !reply.items.every(x=>Number.isInteger(x)&&x>=0&&x<candidates.length)) return null;
      return [...new Set(reply.items as number[])];
    }
    await new Promise<void>(resolve=>setTimeout(resolve,250));
  }
  return null;
}
export async function prepareNativePhoto(candidate:NativePhotoCandidate,response:Response,current:()=>boolean):Promise<boolean> {
  return importNativePhoto(candidate.item,candidate.kind,response,candidate.bytes,current);
}

/** Called only after the canonical account, revision, opt-in and receipt gate.
 * Native misses, disabled migration, and failures all retain the web path. */
export async function matchNativeAwarePhoto(url: string, item?: LocalPhotoRecord, kind?: LocalPhotoKind,
    bytes?: number, authenticated?: boolean, autoWifi?: boolean): Promise<Response | undefined> {
  if (item && kind && bytes) {
    const native = await readNativePhoto(item,kind,bytes);
    if (native) return native;
  }
  const web = await browserLocalCachePorts.matchPhoto(url);
  if (web && authenticated && item && kind && bytes) offerNativePhoto(item,kind,web,bytes);
  if (!web && authenticated && autoWifi && supportsRepair() && !blocked && !repairsPaused && !active && item && kind && bytes && bytes <= limit) {
    active = true;
    try { await send({op:'repair', ...identity(item,kind,bytes)}, 300); } finally { active = false; }
  }
  return web;
}
export async function setNativePhotoRepairEnabled(enabled: boolean): Promise<void> {
  if (!bridge() || !supportsRepair()) return;
  repairsPaused = !enabled;
  const reply = await send({op:'repair-setting', enabled}, 5000);
  if (!reply?.ok) throw Error('native_photo_repair_setting_failed');
}
export async function clearNativePhotoCopies(): Promise<void> {
  if (!bridge()) return;
  blocked = true;
  epoch++;
  const reply = await send({op:'clear'}, 10_000);
  if (!reply?.ok) throw Error('native_photo_clear_failed');
}

/** Feature detection is an acknowledged quota-read; older APKs return no quota. */
export const NATIVE_PHOTO_QUOTAS = [32, 64, 128].map(mib => mib * 1024 * 1024);
export type NativePhotoUsage = { quota: number; used: number | null; reserved: number | null };
function parseQuota(reply: Reply | null): NativePhotoUsage | null {
  if (!reply?.ok || !NATIVE_PHOTO_QUOTAS.includes(reply.quota ?? 0)) return null;
  const nonnegative = (n?: number) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null;
  return {quota: reply.quota!, used: nonnegative(reply.used), reserved: nonnegative(reply.reserved)};
}
export async function readNativePhotoQuota(): Promise<NativePhotoUsage | null> {
  if (!bridge() || !supportsRepair() || blocked) return null;
  // Retry only an explicit transient busy response, never an unknown old bridge.
  for (let attempt = 0; attempt < 3 && !blocked; attempt++) {
    const reply = await send({op:'quota-read'}, 1500);
    if (!reply?.busy) return parseQuota(reply);
    if (attempt < 2) await new Promise<void>(resolve => setTimeout(resolve, 250));
  }
  return null;
}
export async function setNativePhotoQuota(quota: number): Promise<NativePhotoUsage> {
  if (!bridge() || blocked || !NATIVE_PHOTO_QUOTAS.includes(quota)) throw Error('native_photo_quota_invalid');
  const reply = await send({op:'quota-set', quota}, 5000);
  if (!reply?.ok || reply.quota !== quota) throw Error('native_photo_quota_failed');
  const usage = parseQuota(reply);
  if (!usage) throw Error('native_photo_quota_failed');
  return usage;
}

/** One message dispatcher also owns selected originals. No competing onmessage. */
export type OriginalKind = 'video' | 'audio';
export type OriginalSelection = {
  kind: OriginalKind; accountId: string; key: string; remoteId: string; name: string;
  size: number; mimeType: string; uploadedAt: string; driveModifiedAt?: string | null;
  sha256Checksum?: string | null;
};
export const ORIGINAL_QUOTAS = [512 * 1024 ** 2, 2 * 1024 ** 3, 5 * 1024 ** 3];
export const ORIGINAL_HOURS = [24, 48, 72];
export type OriginalUsage = {quota: number; used: number; reserved: number; hours: number};
function originalUsage(reply: Reply | null): OriginalUsage | null {
  if (!reply?.ok || !ORIGINAL_QUOTAS.includes(reply.quota ?? 0) ||
      !ORIGINAL_HOURS.includes(reply.hours ?? 0) ||
      !Number.isSafeInteger(reply.used) || !Number.isSafeInteger(reply.reserved) ||
      reply.used! < 0 || reply.reserved! < 0) return null;
  return {quota:reply.quota!,used:reply.used!,reserved:reply.reserved!,hours:reply.hours!};
}
export async function readOriginalUsage(kind: OriginalKind): Promise<OriginalUsage | null> {
  if (!bridge() || blocked) return null;
  return originalUsage(await send({op:'original-read',kind},2500));
}
export async function configureOriginal(kind: OriginalKind, quota: number, hours: number): Promise<OriginalUsage> {
  if (blocked || !ORIGINAL_QUOTAS.includes(quota) || !ORIGINAL_HOURS.includes(hours)) throw Error('original_config_invalid');
  const usage = originalUsage(await send({op:'original-configure',kind,quota,hours},5000));
  if (!usage || usage.quota !== quota || usage.hours !== hours) throw Error('original_config_unconfirmed');
  return usage;
}
export async function queueOriginal(selection: OriginalSelection): Promise<string> {
  if (blocked || !bridge()) throw Error('original_unavailable');
  const reply = await send({op:'original-download',selection},10000);
  if (!reply?.ok || !reply.job) throw Error('original_queue_unconfirmed');
  return reply.job;
}
export type OriginalJob = {job: string | null; state: string};
export async function originalStatus(job?: string): Promise<OriginalJob | null> {
  if (blocked || !bridge()) return null;
  const reply = await send({op:'original-status',job},5000);
  if (!reply?.ok || !reply.state || !['IDLE','ENQUEUED','RUNNING','BLOCKED','SUCCEEDED','FAILED','CANCELLED'].includes(reply.state)) return null;
  return {job:reply.job ?? null,state:reply.state};
}
export async function cancelOriginal(): Promise<void> {
  if (!(await send({op:'original-cancel'},5000))?.ok) throw Error('original_cancel_unconfirmed');
}

export type SavedOriginal = {id: string; name: string; bytes: number; expires: number};
export async function listSavedOriginals(kind: OriginalKind): Promise<SavedOriginal[] | null> {
  if (!bridge() || blocked) return null;
  const reply = await send({op:'original-list',kind},5000);
  if (!reply?.ok || !Array.isArray(reply.items)) return null;
  return reply.items.filter((row): row is SavedOriginal => Boolean(row && /^[a-f0-9]{64}$/.test(row.id) &&
    typeof row.name === 'string' && Number.isSafeInteger(row.bytes) && row.bytes > 0 &&
    Number.isSafeInteger(row.expires) && row.expires > Date.now()));
}
export async function playSavedOriginal(copy: string): Promise<void> {
  if (blocked || !bridge() || !/^[a-f0-9]{64}$/.test(copy)) throw Error('original_unavailable');
  if (!(await send({op:'original-play',copy},120000))?.ok) throw Error('original_play_unconfirmed');
}
