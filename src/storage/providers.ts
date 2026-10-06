export type ProviderType =
  | 'google-drive'
  | 'cloudflare-r2'
  | 'backblaze-b2'
  | 'oracle-object-storage';

export interface StorageProvider {
  id: string;
  name: string;
  type: ProviderType;
  nominalFreeGB: number;
  status: 'ready-to-connect' | 'connected';
  statusLabel: string;
}

export interface StorageAdapter {
  id: ProviderType;
  connect(): Promise<void>;
  disconnect(accountId: string): Promise<void>;
  getQuota(accountId: string): Promise<{ used: number; limit: number | null }>;
  list(accountId: string, folderId?: string): Promise<unknown[]>;
  upload(accountId: string, file: File, folderId?: string): Promise<{ remoteId: string }>;
  remove(accountId: string, remoteId: string): Promise<void>;
}

// Registry only. No credentials, OAuth tokens, or media bytes belong in this file.
export const providers: StorageProvider[] = [
  ...Array.from({ length: 7 }, (_, index) => ({
    id: `google-${index + 1}`,
    name: `Google Drive · Account ${index + 1}`,
    type: 'google-drive' as const,
    nominalFreeGB: 15,
    status: 'ready-to-connect' as const,
    statusLabel: 'Ready to connect',
  })),
  {
    id: 'r2-1',
    name: 'Cloudflare R2',
    type: 'cloudflare-r2',
    nominalFreeGB: 10,
    status: 'ready-to-connect',
    statusLabel: 'Ready to connect',
  },
  {
    id: 'b2-1',
    name: 'Backblaze B2',
    type: 'backblaze-b2',
    nominalFreeGB: 10,
    status: 'ready-to-connect',
    statusLabel: 'Ready to connect',
  },
  {
    id: 'oracle-1',
    name: 'Oracle Object Storage',
    type: 'oracle-object-storage',
    nominalFreeGB: 20,
    status: 'ready-to-connect',
    statusLabel: 'Ready to connect',
  },
];

export const totalNominalFreeGB = providers.reduce(
  (total, provider) => total + provider.nominalFreeGB,
  0,
);
