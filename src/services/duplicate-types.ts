export interface DuplicateGroupItem {
  key: string;
  remoteId: string;
  accountId: string;
  accountEmail: string;
  storageProvider?: 'google' | 'drime';
  name: string;
  size: number;
  mimeType: string;
  folderKey: string | null;
  uploadedAt: string;
}

export interface DuplicateGroup {
  id: string;
  kind: 'exact';
  count: number;
  reclaimableBytes: number;
  items: DuplicateGroupItem[];
}

export interface DuplicateScanResponse {
  engine: string;
  groups: DuplicateGroup[];
  enriched: number;
  remaining: number;
  checked: number;
  total: number;
  duplicateFiles: number;
  reclaimableBytes: number;
}

