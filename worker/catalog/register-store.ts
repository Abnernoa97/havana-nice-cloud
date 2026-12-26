import { mediaAuditScope } from '../sql-audit';
import type { MediaRecord } from '../../src/services/media-types';
import { mergeIdempotentMediaRecord, findLegacyMediaByRemoteId, projectTrashedMediaRecord, projectMediaRegistrationWrites, isDrimeCatalogAccount, validMediaProviderIdentity, classifyGoogleRemoteIndex, planGoogleIndexBackfill, type GoogleIndexBackfillCandidate } from '../catalog-views';
import { writeTrackedCatalogRevision } from '../catalog-durable-history';
import type { FolderRecord, NativeFreshReceipt } from '../contracts/records';
import { MEDIA_PREFIX, NATIVE_FRESH_PREFIX, NATIVE_FRESH_TTL_MS, CATALOG_REVISION_KEY, REMOTE_MEDIA_PREFIX, FOLDER_PREFIX, remoteMediaIndexKey } from '../storage/keys';
import { FolderStore } from './folder-store';

export class CatalogRegisterStore extends FolderStore {
// region catalog-index-state
  private googleIndexBackfill: {
    token: string; revision: string; generation: number; expiresAt: number;
    candidates: GoogleIndexBackfillCandidate[]; offset: number;
  } | null = null;
  private googleIndexBackfillBusy = false;
// endregion catalog-index-state
// region catalog-register
  async registerMedia(record: MediaRecord): Promise<void> {
    if (!validMediaProviderIdentity(record)) throw new Error('invalid_media_provider_identity');
    // Protect Drime keys even on generic registration.
    const endDrimeOverwrite=record.key.startsWith('drime:')?this.drimeReadCatalog.begin(record.key):null;
    try {
    this.driveRunCache.clear();
    const writes = projectMediaRegistrationWrites(
      record, MEDIA_PREFIX, remoteMediaIndexKey(record.accountId, record.remoteId),
    );
    this.legacyMediaAbsence.noteIndexedWrite(record.accountId, record.remoteId);
    const transition = await this.ctx.storage.transaction(async tx => {
      const from = await tx.get<string>(CATALOG_REVISION_KEY) ?? 'legacy';
      const to = crypto.randomUUID();
      await tx.put(writes);
      if(this.env?.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1')await writeTrackedCatalogRevision(tx,CATALOG_REVISION_KEY,from,to,{media:[record.key],accounts:[]});
      else await tx.put(CATALOG_REVISION_KEY, to);
      return { from, to };
    });
    this.legacyMediaAbsence.noteIndexedWrite(record.accountId, record.remoteId);
    this.auditPoint(mediaAuditScope(record.key),'media-registration','readKeys');
    this.auditPoint(mediaAuditScope(record.key),'media-registration','writeKeys',Object.keys(writes).length+1);
    this.catalogRevisionJournal.record(transition.from, transition.to, { media: [record.key], accounts: [] });
    this.notifyCatalogChanged();
    } finally {endDrimeOverwrite?.();}
  }

  /** Internal maintenance RPC only. Prepare one bounded complete snapshot;
   * no write, no HTTP route, no automatic activation or completion marker.
   */
  async prepareGoogleIndexBackfill() {
    if (this.env.GOOGLE_INDEX_BACKFILL_ENABLED !== '1') return { status: 'disabled' as const };
    if (this.googleIndexBackfillBusy) return { status: 'busy' as const };
    this.googleIndexBackfillBusy = true;
    this.googleIndexBackfill = null;
    try {
      const generation = this.legacyMediaAbsence.generation;
      if (!this.legacyMediaAbsence.isQuiescentGeneration(generation)) return { status: 'restart' as const };
      const snapshot = await this.ctx.storage.transaction(async tx => {
        const revision = await tx.get<string>(CATALOG_REVISION_KEY) ?? 'legacy';
        const rows = await tx.list<MediaRecord>({ prefix: MEDIA_PREFIX, limit: 20_001 });
        this.auditScan('drive','remote-index-backfill',rows,true,true);
        const plan = planGoogleIndexBackfill(rows.entries(), MEDIA_PREFIX, REMOTE_MEDIA_PREFIX);
        return { revision, plan };
      });
      if (!this.legacyMediaAbsence.isQuiescentGeneration(generation)) return { status: 'restart' as const };
      if (!snapshot.plan) return { status: 'limit' as const };
      const { candidates, scanned, invalid, excluded, ambiguousGroups } = snapshot.plan;
      const token = crypto.randomUUID();
      this.googleIndexBackfill = {
        token, revision: snapshot.revision, generation, expiresAt: Date.now() + 10 * 60_000,
        candidates, offset: 0,
      };
      return { status: 'prepared' as const, token, scanned, invalid, excluded, ambiguousGroups, candidates: candidates.length };
    } finally {
      this.googleIndexBackfillBusy = false;
    }
  }

  /** Advance only the server-owned cursor; at most 64 absent index writes.
   * Existing pointers (even stale ones) and every media record remain untouched.
   */
  async applyGoogleIndexBackfillPage(token: string) {
    if (this.env.GOOGLE_INDEX_BACKFILL_ENABLED !== '1') return { status: 'disabled' as const };
    if (this.googleIndexBackfillBusy) return { status: 'busy' as const };
    const session = this.googleIndexBackfill;
    if (!session || session.token !== token) return { status: 'restart' as const };
    const usable = () => Date.now() < session.expiresAt &&
      this.legacyMediaAbsence.isQuiescentGeneration(session.generation);
    if (!usable()) {
      this.googleIndexBackfill = null;
      return { status: 'restart' as const };
    }
    this.googleIndexBackfillBusy = true;
    try {
      const page = session.candidates.slice(session.offset, session.offset + 64);
      const result = await this.ctx.storage.transaction(async tx => {
        if (!usable() || (await tx.get<string>(CATALOG_REVISION_KEY) ?? 'legacy') !== session.revision) return null;
        const indexes = page.length
          ? await tx.get<unknown>(page.map(record => record.indexKey)) : new Map<string, unknown>();
        const missing = page.filter(record => !indexes.has(record.indexKey));
        const records = missing.length
          ? await tx.get<MediaRecord>(missing.map(record => record.storageKey)) : new Map<string, MediaRecord>();
        const writes: Record<string, string> = {};
        for (const candidate of missing) {
          const current = records.get(candidate.storageKey);
          if (!current || current.key !== candidate.key || current.accountId !== candidate.accountId ||
              current.remoteId !== candidate.remoteId ||
              classifyGoogleRemoteIndex(current, candidate.storageKey, MEDIA_PREFIX, undefined, undefined) !== 'missing') return null;
          writes[candidate.indexKey] = candidate.key;
        }
        if (!usable()) return null;
        if (Object.keys(writes).length) await tx.put(writes);
        return { written: Object.keys(writes).length, preserved: page.length - missing.length };
      });
      if (!result) {
        this.googleIndexBackfill = null;
        return { status: 'restart' as const };
      }
      session.offset += page.length;
      const done = session.offset === session.candidates.length;
      if (done) this.googleIndexBackfill = null;
      return { status: done ? 'pass_finished' as const : 'page' as const, ...result,
        processed: session.offset, total: session.candidates.length };
    } catch (error) {
      this.googleIndexBackfill = null;
      throw error;
    } finally {
      this.googleIndexBackfillBusy = false;
    }
  }

  /** Internal, bounded, read-only migration audit. Not an HTTP endpoint.
   * Results are diagnostic; a page never certifies the whole catalog.
   * No repair, migration marker, provider operation, or revision write.
   */
  async auditGoogleRemoteIndexes(cursor: string | null = null, expectedRevision: string | null = null) {
    if (cursor !== null && (!cursor.startsWith(MEDIA_PREFIX) || cursor.length > 2048 || expectedRevision === null)) {
      throw new Error('invalid_index_audit_cursor');
    }
    const pageSize = 64;
    return this.ctx.storage.transaction(async tx => {
      const revision = await tx.get<string>(CATALOG_REVISION_KEY) ?? 'legacy';
      if (expectedRevision !== null && expectedRevision !== revision) {
        return { status: 'restart' as const, revision, nextCursor: null };
      }
      const entries = await tx.list<MediaRecord>({
        prefix: MEDIA_PREFIX,
        ...(cursor === null ? {} : { startAfter: cursor }),
        limit: pageSize + 1,
      });
      const rows = [...entries.entries()].slice(0, pageSize);
      this.auditScan('drive','remote-index-audit',entries,true,true);
      const counts = { excluded: 0, invalid: 0, missing: 0, valid: 0, conflict: 0, stale: 0 };
      const indexKeys = new Set<string>();
      for (const [key, record] of rows) {
        if (classifyGoogleRemoteIndex(record, key, MEDIA_PREFIX, undefined, undefined) === 'missing') {
          indexKeys.add(remoteMediaIndexKey(record.accountId, record.remoteId));
        }
      }
      const indexes = indexKeys.size ? await tx.get<string>([...indexKeys]) : new Map<string, string>();
      const targetKeys = new Set<string>();
      for (const [key, record] of rows) {
        if (classifyGoogleRemoteIndex(record, key, MEDIA_PREFIX, undefined, undefined) !== 'missing') continue;
        const indexedKey = indexes.get(remoteMediaIndexKey(record.accountId, record.remoteId));
        if (typeof indexedKey === 'string' && indexedKey && indexedKey !== record.key) {
          targetKeys.add(MEDIA_PREFIX + indexedKey);
        }
      }
      const targets = targetKeys.size ? await tx.get<MediaRecord>([...targetKeys]) : new Map<string, MediaRecord>();
      for (const [key, record] of rows) {
        const initial = classifyGoogleRemoteIndex(record, key, MEDIA_PREFIX, undefined, undefined);
        if (initial !== 'missing') { counts[initial]++; continue; }
        const indexedKey = indexes.get(remoteMediaIndexKey(record.accountId, record.remoteId));
        const target = typeof indexedKey === 'string' ? targets.get(MEDIA_PREFIX + indexedKey) : undefined;
        counts[classifyGoogleRemoteIndex(record, key, MEDIA_PREFIX, indexedKey, target)]++;
      }
      return {
        status: 'page' as const, revision, scanned: rows.length, counts,
        nextCursor: entries.size > pageSize ? rows[rows.length - 1][0] : null,
      };
    });
  }

  async getMediaByRemoteId(accountId: string, remoteId: string): Promise<MediaRecord | null> {
    const indexKey = remoteMediaIndexKey(accountId, remoteId);
    const indexedMediaKey = await this.ctx.storage.get<string>(indexKey);
    this.auditPoint(isDrimeCatalogAccount(accountId)?'drime':'drive','remote-index','readKeys');

    if (indexedMediaKey) {
      const indexed = await this.ctx.storage.get<MediaRecord>(`${MEDIA_PREFIX}${indexedMediaKey}`);
      this.auditPoint(isDrimeCatalogAccount(accountId)?'drime':'drive','remote-index-target','readKeys');
      if (indexed && indexed.accountId === accountId && indexed.remoteId === remoteId && validMediaProviderIdentity(indexed)) return indexed;
      await this.ctx.storage.delete(indexKey);
    }

    // Drime has no legacy records. A new remote ID never scans Google's entire catalog.
    if (isDrimeCatalogAccount(accountId)) return null;

    // A stale index always uses the original compatibility path.
    if (!indexedMediaKey && this.legacyMediaAbsence.definitelyAbsent(accountId, remoteId)) return null;

    // Revalidate known historical keys atomically; never return cached media.
    if(!indexedMediaKey){
      const knownGeneration=this.legacyMediaAbsence.generation;
      const knownKey=this.legacyMediaAbsence.firstKnownKey(accountId,remoteId);
      if(knownKey){
        const recovered=await this.ctx.storage.transaction(async tx=>{
          if(!this.legacyMediaAbsence.isQuiescentGeneration(knownGeneration)||await tx.get(indexKey)!==undefined)return null;
          const row=await tx.get<MediaRecord>(MEDIA_PREFIX+knownKey);
          if(!row||row.key!==knownKey||row.accountId!==accountId||row.remoteId!==remoteId||!validMediaProviderIdentity(row)||
             !this.legacyMediaAbsence.isQuiescentGeneration(knownGeneration))return null;
          await tx.put(indexKey,row.key);
          return row;
        });
        if(recovered){this.auditPoint('drive','legacy-known-key','writeKeys');return recovered;}
      }
    }

    // Legacy scan preserves order and index backfill.
    const generation = this.legacyMediaAbsence.generation;
    const entries = await this.ctx.storage.list({ prefix: MEDIA_PREFIX });
    // A fixed numeric diagnostic; no keys, names, credentials or SQL writes.
    console.info('hn-sql-scan', { operation: 'legacy-remote-lookup', entries: entries.size });
    this.auditScan('drive','legacy-remote-lookup',entries,false,true);
    this.legacyMediaAbsence.rememberCompleteScan(generation, entries.values() as Iterable<MediaRecord>);
    const legacy = findLegacyMediaByRemoteId(
      entries.values() as Iterable<MediaRecord>, accountId, remoteId,
    );
    if (legacy) {
      await this.ctx.storage.put(indexKey, legacy.key);
      this.auditPoint('drive','remote-index-backfill','writeKeys');
      return legacy;
    }

    return null;
  }

  async registerMediaIdempotent(record: MediaRecord): Promise<MediaRecord> {
    if (!validMediaProviderIdentity(record)) throw new Error('invalid_media_provider_identity');
    const existing = await this.getMediaByRemoteId(record.accountId, record.remoteId);
    if (!existing) {
      await this.registerMedia(record);
      return record;
    }

    const merged = mergeIdempotentMediaRecord(existing, record);
    // A confirmed retry with identical stored metadata must not publish a
    // new catalog revision or trigger a gallery refresh on every device.
    if (JSON.stringify(merged) === JSON.stringify(existing)) return existing;

    await this.registerMedia(merged);
    return merged;
  }

  /** Reserve a provider-generated unused identity before disclosing the upload session.
   * No catalog scan, no change to the revision, no provider credentials in the receipt.
   */
  async reserveFreshNativeGoogleIdentity(accountId: string, remoteId: string, size: number) {
    if (!/^[A-Za-z0-9_-]{1,256}$/.test(remoteId) || !Number.isSafeInteger(size) || size <= 0 ||
        !accountId || accountId.startsWith('drime:')) return false;
    const indexKey = remoteMediaIndexKey(accountId, remoteId);
    const receiptKey = NATIVE_FRESH_PREFIX + indexKey;
    return this.ctx.storage.transaction(async tx => {
      if (await tx.get(indexKey) !== undefined || await tx.get(receiptKey) !== undefined) return false;
      const receipt: NativeFreshReceipt = { accountId, remoteId, size, expiresAt: Date.now() + NATIVE_FRESH_TTL_MS };
      await tx.put(receiptKey, receipt);
      return true;
    });
  }

  /** A provider-reserved identity can never belong to a preexisting legacy file.
   * Consume the receipt and write index, media, revision in ONE transaction.
   * Existing/old sessions use the legacy idempotent path; a receipt without
   * verified provider metadata must wait rather than invent a successful upload.
   */
  async registerFreshNativeGoogleMedia(record: MediaRecord, confirmed: { id?: string; size?: string; trashed?: boolean } | null) {
    if (!validMediaProviderIdentity(record) || record.accountId.startsWith('drime:')) return { kind: 'legacy' as const };
    const indexKey = remoteMediaIndexKey(record.accountId, record.remoteId);
    const receiptKey = NATIVE_FRESH_PREFIX + indexKey;
    const transition = await this.ctx.storage.transaction(async tx => {
      const receipt = await tx.get<NativeFreshReceipt>(receiptKey);
      if (!receipt || receipt.expiresAt <= Date.now()) return { kind: 'legacy' as const };
      if (receipt.accountId !== record.accountId || receipt.remoteId !== record.remoteId ||
          confirmed?.id !== receipt.remoteId || confirmed.trashed !== false ||
          Number(confirmed.size) !== receipt.size || record.size !== receipt.size) return { kind: 'pending' as const };
      const pointer = await tx.get<string>(indexKey);
      if (pointer !== undefined) {
        // Preserve concurrent Drive imports; return only a verified canonical row.
        const existing = typeof pointer === 'string' && pointer ? await tx.get<MediaRecord>(MEDIA_PREFIX + pointer) : undefined;
        if (!existing || existing.key !== pointer || existing.accountId !== record.accountId ||
            existing.remoteId !== record.remoteId || !validMediaProviderIdentity(existing)) return { kind: 'pending' as const };
        await tx.delete(receiptKey);
        return { kind: 'registered' as const, item: existing };
      }
      if (await tx.get(MEDIA_PREFIX + record.key) !== undefined) return { kind: 'pending' as const };
      const folderExists = !record.folderKey || Boolean(await tx.get<FolderRecord>(FOLDER_PREFIX + record.folderKey));
      const item = folderExists ? record : projectTrashedMediaRecord(record, new Date().toISOString(), true);
      const from = await tx.get<string>(CATALOG_REVISION_KEY) ?? 'legacy';
      const to = crypto.randomUUID();
      await tx.put(projectMediaRegistrationWrites(item, MEDIA_PREFIX, indexKey));
      if(this.env?.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1')await writeTrackedCatalogRevision(tx,CATALOG_REVISION_KEY,from,to,{media:[item.key],accounts:[]});
      else await tx.put(CATALOG_REVISION_KEY, to);
      await tx.delete(receiptKey);
      return { kind: 'committed' as const, item, from, to };
    });
    if (transition.kind === 'committed') {
      this.driveRunCache.clear();
      this.legacyMediaAbsence.noteIndexedWrite(transition.item.accountId, transition.item.remoteId);
      this.catalogRevisionJournal.record(transition.from, transition.to, { media: [transition.item.key], accounts: [] });
      this.notifyCatalogChanged();
      return { kind: 'registered' as const, item: transition.item };
    }
    return transition;
  }

  /** Late native uploads never recreate deleted albums. */
  async registerNativeMediaRecoverable(record: MediaRecord): Promise<MediaRecord> {
    if (record.folderKey && !await this.ctx.storage.get<FolderRecord>(FOLDER_PREFIX + record.folderKey)) {
      const existing = await this.getMediaByRemoteId(record.accountId, record.remoteId);
      if (existing) return existing; // Preserve a prior move, trash or restoration.
      const recovered = projectTrashedMediaRecord(record, new Date().toISOString(), true);
      await this.registerMedia(recovered);
      return recovered;
    }
    return this.registerMediaIdempotent(record);
  }

// endregion catalog-register
}
