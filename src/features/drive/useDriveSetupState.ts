import { useState } from 'react';

/** Google Drive OAuth setup and return-session metadata only.
 * Tokens, connected accounts and sync remain in their existing owners.
 */
export default function useDriveSetupState() {
  // Preserve the profile when returning from Google's OAuth consent page.
  const [showStorageInfo, setShowStorageInfo] = useState(
    () => window.sessionStorage.getItem('hn_drive_setup_open') === '1',
  );
  const [showAddDriveSetup, setShowAddDriveSetup] = useState(
    () => window.sessionStorage.getItem('hn_drive_setup_open') === '1',
  );
  // Google confirms OAuth server-side; retain the success indicator after
  // the browser URL is cleaned by the existing auto-sync redirect logic.
  const [driveLinkConfirmed, setDriveLinkConfirmed] = useState(
    () => window.sessionStorage.getItem('hn_drive_link_in_progress') === '1' &&
      new URLSearchParams(window.location.search).get('google') === 'connected',
  );
  // Keep existing authenticated OAuth session markers and redirect unchanged.
  // No Google Drive data or OAuth tokens are read or written here.
  const toggleDriveSetup = () => {
    if (showAddDriveSetup) {
      setShowAddDriveSetup(false);
      setDriveLinkConfirmed(false);
      window.sessionStorage.removeItem('hn_drive_setup_open');
      window.sessionStorage.removeItem('hn_drive_link_in_progress');
    } else {
      setShowAddDriveSetup(true);
      setDriveLinkConfirmed(false);
      window.sessionStorage.setItem('hn_drive_setup_open', '1');
      window.sessionStorage.removeItem('hn_drive_link_in_progress');
    }
  };
  const startDriveOAuth = () => {
    window.sessionStorage.setItem('hn_drive_setup_open', '1');
    window.sessionStorage.setItem('hn_drive_link_in_progress', '1');
    window.location.href = '/api/oauth/google/start';
  };
  const finishDriveSetup = () => {
    setShowAddDriveSetup(false);
    setDriveLinkConfirmed(false);
    window.sessionStorage.removeItem('hn_drive_setup_open');
    window.sessionStorage.removeItem('hn_drive_link_in_progress');
  };
  return {
    toggleDriveSetup,
    startDriveOAuth,
    finishDriveSetup,
    showStorageInfo,
    setShowStorageInfo,
    showAddDriveSetup,
    setShowAddDriveSetup,
    driveLinkConfirmed,
    setDriveLinkConfirmed,
  };
}
