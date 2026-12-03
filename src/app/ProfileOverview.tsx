import { lazy, Suspense, type ComponentProps } from 'react';
// Read-only Cloudflare analytics is not part of the offline gallery critical path.
const CloudflareUsage = lazy(() => import('../features/profile/CloudflareUsage'));
import { ProfileHeader } from '../features/profile/ProfileHeader';
import { ProfileStorageCard } from '../features/profile/ProfileStorageCard';
import ProfileLogoutCard from '../features/profile/ProfileLogoutCard';
import ProfileAdminPanel from '../features/profile/ProfileAdminPanel';
import OfflineProfileSection from '../features/offline/OfflineProfileSection';
import DriveAccountsSection from '../features/drive/DriveAccountsSection';
import DrimeAccountRow, { type DrimeQuota } from '../features/drime/DrimeAccountRow';
import DriveSyncRow from '../features/drive/DriveSyncRow';
import { formatStorage } from '../services/media-utilities';

interface ProfileOverviewProps {
  onBack: () => void;
  storage: ComponentProps<typeof ProfileStorageCard>;
  offline: ComponentProps<typeof OfflineProfileSection>;
  admin: Omit<ComponentProps<typeof ProfileAdminPanel>, 'driveSyncEntry'>;
  driveSync: ComponentProps<typeof DriveSyncRow>;
  drive: ComponentProps<typeof DriveAccountsSection>;
  onLogout: () => void;
  drimeQuota: DrimeQuota|null;
  onDrimeQuota: (quota:DrimeQuota|null)=>void;
}

/** Pure profile layout. Auth, Google OAuth, Offline, Drive and
 * destructive actions retain their single coordinators in App/features.
 * This component has no effects, listeners, storage calls or API requests.
 */
export default function ProfileOverview({
  onBack, storage, offline, admin, driveSync, drive, onLogout, drimeQuota, onDrimeQuota,
}: ProfileOverviewProps) {
  const ready=drimeQuota?.connected&&drimeQuota.writeReady?drimeQuota:null;
  const totals=ready?{usedBytes:storage.usedBytes+ready.usedBytes,connectedBytes:storage.connectedBytes+ready.totalBytes,availableBytes:storage.availableBytes+ready.availableBytes}:storage;
  return (
    <>
      <ProfileHeader onBack={onBack} />
      <ProfileStorageCard {...totals} providerSummary={`Google Drive: ${formatStorage(storage.connectedBytes)} · Drime: ${ready?formatStorage(ready.totalBytes):drimeQuota===null?'Consultando…':drimeQuota.connected?`${formatStorage(drimeQuota.totalBytes)} (solo consulta)`:'Sin confirmar'}`} />
      <OfflineProfileSection {...offline} />
      <Suspense fallback={<div className="galaxyProfileSection hnCloudSection" role="status">Cargando monitor de Cloudflare…</div>}>
        <CloudflareUsage />
      </Suspense>
      <ProfileAdminPanel {...admin} drimeConnected={drimeQuota?.connected===true} driveSyncEntry={<DriveSyncRow {...driveSync} />} />
      <DriveAccountsSection {...drive} additionalAccounts={<DrimeAccountRow quota={drimeQuota} onQuota={onDrimeQuota} />} />
      <ProfileLogoutCard onLogout={onLogout} />
    </>
  );
}
