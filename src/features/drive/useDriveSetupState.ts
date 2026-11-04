import { useState } from 'react';

/** Existing two-step Drive setup state. This is presentation/session metadata
 * only; OAuth, tokens, catalog requests and sync remain in their one owner.
 */
export default function useDriveSetupState() {
  // Preserve the two-step Drive setup when returning from Google Cloud
  // Console or Google's OAuth consent page in the Android WebView.
  const [showStorageInfo, setShowStorageInfo] = useState(
    () => window.sessionStorage.getItem('hn_drive_setup_open') === '1',
  );
  const [showAddDriveSetup, setShowAddDriveSetup] = useState(
    () => window.sessionStorage.getItem('hn_drive_setup_open') === '1',
  );
  // The admin can paste the exact Google Cloud Console URL they trust.
  // Store it locally so the next account does not require finding it again.
  const [driveConsoleLink, setDriveConsoleLink] = useState(() => {
    try { return window.localStorage.getItem('hn_drive_console_link') ?? ''; }
    catch { return ''; }
  });
  const validDriveConsoleLink = (() => {
    try {
      const target = new URL(driveConsoleLink.trim());
      return target.protocol === 'https:' && target.hostname === 'console.cloud.google.com';
    } catch {
      return false;
    }
  })();
  // Google confirms OAuth server-side; retain the success indicator after
  // the browser URL is cleaned by the existing auto-sync redirect logic.
  const [driveLinkConfirmed, setDriveLinkConfirmed] = useState(
    () => window.sessionStorage.getItem('hn_drive_link_in_progress') === '1' &&
      new URLSearchParams(window.location.search).get('google') === 'connected',
  );
  return {
    showStorageInfo,
    setShowStorageInfo,
    showAddDriveSetup,
    setShowAddDriveSetup,
    driveConsoleLink,
    setDriveConsoleLink,
    driveLinkConfirmed,
    setDriveLinkConfirmed,
    validDriveConsoleLink,
  };
}
