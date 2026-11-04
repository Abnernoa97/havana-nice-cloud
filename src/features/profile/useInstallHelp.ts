import { useEffect, useState } from 'react';

/** PWA installation help owns its UI state and two original browser listeners.
 * Obsolete install prompt payload and installed-mode states were never read;
 * do not retain inert state or introduce a second install flow.
 * The beforeinstallprompt default remains suppressed just as before.
 */
export default function useInstallHelp() {
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  useEffect(() => {
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
    };
    const handleInstalled = () => {
      setShowInstallHelp(false);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);
  return { showInstallHelp, setShowInstallHelp };
}
