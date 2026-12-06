/** Canonical media record shared by gallery and viewer. */
export interface MediaRecord {
  key: string;
  remoteId: string;
  accountId: string;
  accountEmail: string;
  /** Absent on existing records: Google Drive. Source still means import origin. */
  storageProvider?: 'google-drive' | 'drime';
  /** Drime entry locator (not a token or a signed URL). */
  remoteHash?: string;
  /** Verified private Drime derivative; never a separate gallery record. */
  drimeThumbnail?: {remoteId:string;remoteHash:string;size:number;sha256:string};
  /** Independent verified screen-resolution Drime derivative (not the original). */
  drimeDisplayPreview?: {remoteId:string;remoteHash:string;size:number;sha256:string;width:number;height:number};
  name: string;
  size: number;
  mimeType: string;
  eventName: string;
  folderKey: string | null;
  uploadedAt: string;
  trashedAt?: string | null;
  driveTrashed?: boolean;
  source?: 'app' | 'google-drive';
  driveParentId?: string | null;
  driveModifiedAt?: string | null;
  driveSyncRunId?: string;
  md5Checksum?: string | null;
  sha256Checksum?: string | null;
}

export type LocalThumbnailPermission = 'online' | 'offline' | 'pending' | null;

// Composition-injected optional preparation; the viewer owns its lifetime,
// the provider owns capability, integrity, encoding and transfer.
export type PrepareHistoricalDisplay=(item:MediaRecord,ownedUrl:string,readLive:()=>MediaRecord|undefined,stillCurrent:()=>boolean,signal:AbortSignal)=>Promise<void>;

/** Resolved playback source for the active gallery video (remote or local OPFS). */
export interface OfflineVideoPlayback {
  key: string;
  url: string | null;
  loading: boolean;
  found: boolean;
}
