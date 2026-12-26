import type { MediaRecord } from '../../src/services/media-types';
import { type DrimeReadService } from '../../integrations/drime/delivery';
import { type DisplayMutationPort, type DisplayRecoveryPort } from '../../integrations/drime/display-preview';
import { type DrimeMutationService } from '../../integrations/drime/coordinator';
import type { GoogleAccountStore } from '../storage/rpc';
export interface Env {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  APP_ACCESS_PASSWORD?: string;
  App_access_password?: string;
  CF_ANALYTICS_TOKEN?: string;
  CF_ANALYTICS_ACCOUNT_ID?: string;
  CF_ANALYTICS_NAMESPACE_ID?: string;
  GOOGLE_ACCOUNTS: DurableObjectNamespace<GoogleAccountStore>;
  DRIME_STORAGE?: DrimeReadService & DrimeMutationService & Partial<DisplayMutationPort & DisplayRecoveryPort> & { deleteDisplayEntry?(original: {remoteId:string;remoteHash:string;size:number},preview: NonNullable<MediaRecord['drimeDisplayPreview']>):Promise<{deleted:boolean}>; getQuota(): Promise<unknown>; testStorage(): Promise<unknown> };
  DRIME_DISPLAY_PREVIEW_ENABLED?: string;
  DRIME_WRITE_ENABLED?: string;
  DRIME_NATIVE_WRITE_ENABLED?: string;
  DRIME_NATIVE_PILOT_MIB?: string;
  DRIME_DIRECT_V2_ENABLED?: string;
  GOOGLE_INDEX_BACKFILL_ENABLED?: string;
  CATALOG_DELTA_ENABLED?: string;
  CATALOG_DURABLE_HISTORY_WRITE_ENABLED?:string;
  CATALOG_DURABLE_PROOF_SECRET?:string;
  CATALOG_DURABLE_ARM_ENABLED?:string;
  GOOGLE_AUTO_FULL_SYNC_PAUSED?:string;
  NATIVE_GOOGLE_DIRECT_INDEX_ENABLED?: string;
}

