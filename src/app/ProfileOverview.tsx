import { lazy, Suspense, type ComponentProps } from 'react';
// Read-only Cloudflare analytics is not part of the offline gallery critical path.
const CloudflareUsage = lazy(() => import('../features/profile/CloudflareUsage'));
import { ProfileHeader } from '../features/profile/ProfileHeader';
import { ProfileStorageCard } from '../features/profile/ProfileStorageCard';
import ProfileLogoutCard from '../features/profile/ProfileLogoutCard';
import ProfileAdminPanel from '../features/profile/ProfileAdminPanel';
import OfflineProfileSection from '../features/offline/OfflineProfileSection';
import DriveAccountsSection from '../features/drive/DriveAccountsSection';
import DrimeAccountRow from '../features/drime/DrimeAccountRow';
import type { DrimeQuota } from '../services/drime-types';
import DriveSyncRow from '../features/drive/DriveSyncRow';
import { formatStorage } from '../services/media-utilities';
import { unifiedStorage } from '../features/profile/unifiedStorage';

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
  const {totals,complete,connectedDrime}=unifiedStorage(storage,drimeQuota);
  return (
    <>
      <ProfileHeader onBack={onBack} />
      <ProfileStorageCard {...totals} partial={!complete} providerSummary={`Google Drive: ${formatStorage(storage.connectedBytes)} · Drime: ${connectedDrime?formatStorage(connectedDrime.totalBytes):drimeQuota===null?'Consultando…':'Sin confirmar'}`} />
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
