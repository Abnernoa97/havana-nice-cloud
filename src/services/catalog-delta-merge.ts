import { hasVerifiedBootstrapCatalog, validSnapshotCertificate } from './catalog-conditional-version';

/** Candidate delta application contract. No network, persistence or UI effects.
 * Reject anything that cannot reproduce the authoritative full view exactly.
 * The HTTP layer must still authenticate every request; proof is not auth.
 * The certificate is separate from the offline snapshot.
 */
type CatalogObject = Record<string, unknown>;
function catalogObject(value: unknown): value is CatalogObject {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}
function catalogRevision(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}
function safeCatalogKey(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 1024;
}
function catalogDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(value);
}
function validQuota(value: unknown): boolean {
  return value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);
}

export function applyCertifiedCatalogDelta(
  base: unknown, baseEtag: string | null, baseProof: unknown,
  delta: unknown, responseEtag: string | null,
): { data: CatalogObject; etag: string; snapshotProof: string } | null {
  if (!baseEtag || !responseEtag || !validSnapshotCertificate(baseProof) ||
      !hasVerifiedBootstrapCatalog(base, baseEtag) || !catalogObject(base) ||
      !catalogObject(delta) || delta.kind !== 'catalog-delta-v1') return null;
  const proof = base.catalogIntegrity as CatalogObject;
  if (!catalogRevision(delta.baseRevision) || delta.baseRevision !== proof.revision ||
      !catalogRevision(delta.revision) || delta.revision === delta.baseRevision ||
      baseEtag.replace(/^W\//, '') !== '"hn-catalog-' + delta.baseRevision + '"' ||
      responseEtag.replace(/^W\//, '') !== '"hn-catalog-' + delta.revision + '"' ||
      !validSnapshotCertificate(delta.snapshotProof) || delta.snapshotProof === baseProof) return null;
  if (!Array.isArray(delta.mediaUpserts) || !Array.isArray(delta.removedMediaKeys) ||
      !Array.isArray(delta.accountUpserts)) return null;
  if ('folderUpserts' in delta && !Array.isArray(delta.folderUpserts)) return null;
  const addedFolders = (delta.folderUpserts ?? []) as unknown[];
  const changes = delta.mediaUpserts.length + delta.removedMediaKeys.length + delta.accountUpserts.length + addedFolders.length;
  if (!changes || changes > (delta.largeDelta === true ? 512 : 128)) return null;
  const accounts = (base.accounts as CatalogObject[]).slice();
  let folders = base.folders as CatalogObject[];
  const items = base.items as CatalogObject[];
  const folderKeys = new Set(folders.map(folder => folder.key));
  // Additions only: updates/deletes still require the authoritative full path.
  if (addedFolders.length) {
    const validFolder=(f:unknown):f is CatalogObject=>catalogObject(f)&&safeCatalogKey(f.key)&&typeof f.name==='string'&&(f.parentKey===null||safeCatalogKey(f.parentKey));
    if(!folders.every(validFolder))return null;
    const nextFolders=folders.slice();
    const newKeys=new Set<string>();
    for(const folder of addedFolders){
      if(!validFolder(folder)||folderKeys.has(folder.key)||!catalogDate(folder.createdAt)||!Number.isFinite(folder.sortOrder)||!Object.keys(folder).every(k=>['key','name','parentKey','createdAt','sortOrder'].includes(k)))return null;
      const key=folder.key as string;newKeys.add(key);folderKeys.add(key);nextFolders.push(folder);
    }
    // A missing parent or cycle cannot be accepted as an exact full view.
    const byKey=new Map(nextFolders.map(f=>[f.key,f]));
    for(const key of newKeys){
      const seen=new Set<unknown>([key]);let parent=byKey.get(key)!.parentKey;
      while(parent!==null){if(seen.has(parent)||!byKey.has(parent))return null;seen.add(parent);parent=byKey.get(parent)!.parentKey;}
    }
    // Same parent-first, finite sortOrder, then locale name as full catalogue.
    const cmp=(a:CatalogObject,b:CatalogObject)=>{
      const parent=String(a.parentKey??'').localeCompare(String(b.parentKey??''));if(parent)return parent;
      const x=Number.isFinite(a.sortOrder)?a.sortOrder as number:null,y=Number.isFinite(b.sortOrder)?b.sortOrder as number:null;
      if(x!==null&&y!==null&&x!==y)return x-y;if(x!==null&&y===null)return -1;if(x===null&&y!==null)return 1;
      return String(a.name).localeCompare(String(b.name));
    };
    for(let i=1;i<folders.length;i++)if(cmp(folders[i-1],folders[i])>0)return null;
    nextFolders.sort(cmp);
    // Never guess SQLite tie order when a new row shares a comparator tie.
    for(let i=1;i<nextFolders.length;i++)if(cmp(nextFolders[i-1],nextFolders[i])===0&&(newKeys.has(nextFolders[i-1].key as string)||newKeys.has(nextFolders[i].key as string)))return null;
    folders=nextFolders;
  }
  // Quota is the only tracked account change. Preserve order and all other
  // metadata, rejecting new or altered identities and any private credential.
  const accountPositions = new Map(accounts.map((account, index) => [account.id, index]));
  const seenAccounts = new Set<string>();
  for (const account of delta.accountUpserts) {
    if (!catalogObject(account) || !safeCatalogKey(account.id) || seenAccounts.has(account.id) ||
        !validQuota(account.quotaLimit) || !validQuota(account.quotaUsage) ||
        'refreshToken' in account || 'accessToken' in account) return null;
    const position = accountPositions.get(account.id);
    if (position === undefined) return null;
    const previous = accounts[position];
    const keys = new Set([...Object.keys(previous), ...Object.keys(account)]);
    for (const key of keys) {
      if (key !== 'quotaLimit' && key !== 'quotaUsage' && previous[key] !== account[key]) return null;
    }
    seenAccounts.add(account.id);
    accounts[position] = { ...previous, quotaLimit: account.quotaLimit, quotaUsage: account.quotaUsage };
  }
  // The full view sorts dates stably after SQLite's UTF-8 key order.
  // Reproduce touched ASCII-key tie groups; keep uncertain legacy groups safe.
  const media = new Map<string, CatalogObject>();
  let previousDate: string | undefined;
  for (const item of items) {
    if (!safeCatalogKey(item.key) || !catalogDate(item.uploadedAt) || item.trashedAt ||
        (previousDate !== undefined && previousDate.localeCompare(item.uploadedAt) < 0)) return null;
    previousDate = item.uploadedAt;
    media.set(item.key, item);
  }
  const changedMedia = new Set<string>();
  for (const key of delta.removedMediaKeys) {
    if (!safeCatalogKey(key) || changedMedia.has(key)) return null;
    changedMedia.add(key);
    media.delete(key);
  }
  const repositioned = new Set<string>();
  for (const item of delta.mediaUpserts) {
    if (!catalogObject(item) || !safeCatalogKey(item.key) || changedMedia.has(item.key) ||
        !catalogDate(item.uploadedAt) || !safeCatalogKey(item.accountId) || item.trashedAt ||
        (item.folderKey !== null && (!safeCatalogKey(item.folderKey) ||
          (!item.folderKey.startsWith('gdrive-') && !folderKeys.has(item.folderKey))))) return null;
    const previous = media.get(item.key);
    if (!previous || previous.uploadedAt !== item.uploadedAt) repositioned.add(item.key);
    changedMedia.add(item.key);
    media.set(item.key, item);
  }
  const nextItems = [...media.values()].sort((a, b) =>
    (b.uploadedAt as string).localeCompare(a.uploadedAt as string));
  for (let start=0;start<nextItems.length;) {
    let end=start+1;
    while(end<nextItems.length&&(nextItems[start].uploadedAt as string).localeCompare(nextItems[end].uploadedAt as string)===0)end++;
    if(end-start>1){
      const group=nextItems.slice(start,end);
      if(group.some(item=>repositioned.has(item.key as string))){
        let previousKey='';
        for(const item of group){
          const key=item.key as string;
          if(!/^[\x21-\x7e]+$/.test(key))return null;
          if(!repositioned.has(key)){
            if(previousKey&&previousKey>=key)return null;
            previousKey=key;
          }
        }
        group.sort((a,b)=>(a.key as string)<(b.key as string)?-1:(a.key as string)>(b.key as string)?1:0);
        for(let i=0;i<group.length;i++)nextItems[start+i]=group[i];
      }
    }
    start=end;
  }
  const data = {
    google: base.google, accounts, folders, items: nextItems,
    catalogIntegrity: { consistent: true, revision: delta.revision,
      accounts: accounts.length, folders: folders.length, items: nextItems.length },
  };
  if (!hasVerifiedBootstrapCatalog(data, responseEtag)) return null;
  return { data, etag: responseEtag, snapshotProof: delta.snapshotProof };
}


/** Same-origin bootstrap negotiation. Request and cancellation remain owned by
 * App. On a rejected partial response, at most one unconditional legacy read;
 * never retry authorization, network or quota errors. No certificate storage. */
export async function negotiateCatalogBootstrap(
  base: { data: unknown; etag: string | null } | null,
  baseProof: string | null,
  request: (incremental: boolean) => Promise<Response | null>,
  isCurrent: () => boolean,
  report: (event: 'deltaAccepted' | 'deltaRejected') => void,
): Promise<{ response: Response | null; payload: unknown; snapshotProof: string | null; usedDelta: boolean }> {
  let response = await request(true);
  let payload: unknown = response?.ok ? await response.json().catch(() => null) : null;
  if (response?.ok && catalogObject(payload) && payload.kind === 'catalog-delta-v1') {
    const merged = base && applyCertifiedCatalogDelta(base.data, base.etag, baseProof, payload, response.headers.get('etag'));
    if (merged) {
      report('deltaAccepted');
      return { response, payload: merged.data, snapshotProof: merged.snapshotProof, usedDelta: true };
    }
    report('deltaRejected');
    if (!isCurrent()) return { response: null, payload: null, snapshotProof: null, usedDelta: false };
    response = await request(false);
    payload = response?.ok ? await response.json().catch(() => null) : null;
  }
  const proof = response?.headers.get('x-hn-catalog-snapshot-proof');
  const etag = response?.headers.get('etag');
  return { response, payload, usedDelta: false,
    snapshotProof: response?.ok && etag && validSnapshotCertificate(proof) &&
      hasVerifiedBootstrapCatalog(payload, etag) ? proof : null };
}
