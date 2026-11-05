import type { ComponentProps } from 'react';
import CloudflareUsage from './CloudflareUsage';
import { ProfileHeader } from './ProfileHeader';
import { ProfileStorageCard } from './ProfileStorageCard';
import ProfileLogoutCard from './ProfileLogoutCard';
import ProfileAdminPanel from './ProfileAdminPanel';
import OfflineProfileSection from '../offline/OfflineProfileSection';
import DriveAccountsSection from '../drive/DriveAccountsSection';
import DriveSyncRow from '../drive/DriveSyncRow';

interface ProfileOverviewProps {
  onBack: () => void;
  storage: ComponentProps<typeof ProfileStorageCard>;
  offline: ComponentProps<typeof OfflineProfileSection>;
  admin: Omit<ComponentProps<typeof ProfileAdminPanel>, 'driveSyncEntry'>;
  driveSync: ComponentProps<typeof DriveSyncRow>;
  drive: ComponentProps<typeof DriveAccountsSection>;
  onLogout: () => void;
}

/** Pure profile layout. Auth, Google OAuth, Offline, Drive and
 * destructive actions retain their single coordinators in App/features.
 * This component has no effects, listeners, storage calls or API requests.
 */
export default function ProfileOverview({
  onBack, storage, offline, admin, driveSync, drive, onLogout,
}: ProfileOverviewProps) {
  return (
    <>
      <ProfileHeader onBack={onBack} />
      <ProfileStorageCard {...storage} />
      <OfflineProfileSection {...offline} />
      <CloudflareUsage />
      <ProfileAdminPanel {...admin} driveSyncEntry={<DriveSyncRow {...driveSync} />} />
      <DriveAccountsSection {...drive} />
      <ProfileLogoutCard onLogout={onLogout} />
    </>
  );
}
