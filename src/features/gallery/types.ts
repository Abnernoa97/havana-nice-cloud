export interface FolderRecord {
  key: string;
  name: string;
  parentKey: string | null;
  createdAt: string;
  sortOrder?: number;
  manualParent?: boolean;
  source?: 'app' | 'google-drive';
  sourceAccountId?: string;
  sourceRemoteId?: string;
  driveSyncRunId?: string;
}

