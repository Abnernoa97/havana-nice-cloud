import type { ComponentProps } from 'react';
import CloudflareUsage from '../features/profile/CloudflareUsage';
import { ProfileHeader } from '../features/profile/ProfileHeader';
import { ProfileStorageCard } from '../features/profile/ProfileStorageCard';
import ProfileLogoutCard from '../features/profile/ProfileLogoutCard';
import ProfileAdminPanel from '../features/profile/ProfileAdminPanel';
import OfflineProfileSection from '../features/offline/OfflineProfileSection';
import OfflineVideoProfilePilot from '../features/offline-video/OfflineVideoProfilePilot';
import DriveAccountsSection from '../features/drive/DriveAccountsSection';
import DriveSyncRow from '../features/drive/DriveSyncRow';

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
      <OfflineProfileSection {...offline} videoPilot={<OfflineVideoProfilePilot />} />
      <CloudflareUsage />
      <ProfileAdminPanel {...admin} driveSyncEntry={<DriveSyncRow {...driveSync} />} />
      <DriveAccountsSection {...drive} />
      <ProfileLogoutCard onLogout={onLogout} />
    </>
  );
}
