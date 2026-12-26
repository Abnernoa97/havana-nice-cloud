import { useEffect, useRef, useState } from 'react';
import { nextCloudQuotaProbeUtc } from '../../services/catalog-conditional-version';
import { type AuthStatus } from '../../services/auth-types';
import type { MediaRecord } from '../../services/media-types';

export function useSessionState() {
// region useSessionState
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  // Connectivity and catalog availability are separate facts.
  const [offlineMode, setOfflineMode] = useState(!navigator.onLine);
  const [catalogRecovery,setCatalogRecovery]=useState(false);
  const catalogReadOnly=offlineMode||catalogRecovery;
  useEffect(()=>{
    const disconnected=()=>{setOfflineMode(true);setFileSessionConfirmed(false);};
    window.addEventListener('offline',disconnected);
    return()=>window.removeEventListener('offline',disconnected);
  },[]);
  // Only a successful, authenticated /api/bootstrap (200 or 304) grants
  // cache-first thumbnail access while online. Never trust the optimistic
  // saved-catalog state at startup before the server answers.
  const [onlineCatalogVerified, setOnlineCatalogVerified] = useState<Map<string, MediaRecord> | null>(null);
  const confirmedOnlineCatalogRef=useRef(false);
  const [awaitingOnlineSession, setAwaitingOnlineSession] = useState(false);
  // Separate confirmed HTTP session from the catalog's bootstrap completion.
  const [fileSessionConfirmed,setFileSessionConfirmed]=useState(false);
  // A previously verified index is for startup browsing, not a current SQL proof.
  const onlineStartupIndexRef=useRef(false);
  const onlineStartupSavedEtagRef=useRef<string|null>(null);
  // Read-only, device-local diagnosis of private API access; no secrets or tokens.
  const [offlineConnectionInfo, setOfflineConnectionInfo] = useState('');
  // Cloudflare's free Durable Object row quota resets at midnight UTC.
  // Keep this local backoff across WebView restarts, never in the photo cache.
  const cloudQuotaUntilRef = useRef<number>((() => {
    try {
      const stored = Number(window.localStorage.getItem('hn-cloud-quota-until') || 0);
      return stored > Date.now() && stored <= nextCloudQuotaProbeUtc(new Date()) ? stored : 0;
    } catch { return 0; }
  })());
  // The signed certificate belongs to the exact authenticated catalog.
  const catalogProofRef = useRef<{ data: unknown; etag: string; proof: string } | null>(null);
// endregion useSessionState
  return [
    auth, setAuth, offlineMode, setOfflineMode, catalogRecovery,
    setCatalogRecovery, catalogReadOnly, onlineCatalogVerified, setOnlineCatalogVerified, confirmedOnlineCatalogRef,
    awaitingOnlineSession, setAwaitingOnlineSession, fileSessionConfirmed, setFileSessionConfirmed, onlineStartupIndexRef,
    onlineStartupSavedEtagRef, offlineConnectionInfo, setOfflineConnectionInfo, cloudQuotaUntilRef, catalogProofRef,
  ] as const;
}

export type UseSessionStateValues = {
  auth: ReturnType<typeof useSessionState>[0];
  setAuth: ReturnType<typeof useSessionState>[1];
  offlineMode: ReturnType<typeof useSessionState>[2];
  setOfflineMode: ReturnType<typeof useSessionState>[3];
  catalogRecovery: ReturnType<typeof useSessionState>[4];
  setCatalogRecovery: ReturnType<typeof useSessionState>[5];
  catalogReadOnly: ReturnType<typeof useSessionState>[6];
  onlineCatalogVerified: ReturnType<typeof useSessionState>[7];
  setOnlineCatalogVerified: ReturnType<typeof useSessionState>[8];
  confirmedOnlineCatalogRef: ReturnType<typeof useSessionState>[9];
  awaitingOnlineSession: ReturnType<typeof useSessionState>[10];
  setAwaitingOnlineSession: ReturnType<typeof useSessionState>[11];
  fileSessionConfirmed: ReturnType<typeof useSessionState>[12];
  setFileSessionConfirmed: ReturnType<typeof useSessionState>[13];
  onlineStartupIndexRef: ReturnType<typeof useSessionState>[14];
  onlineStartupSavedEtagRef: ReturnType<typeof useSessionState>[15];
  offlineConnectionInfo: ReturnType<typeof useSessionState>[16];
  setOfflineConnectionInfo: ReturnType<typeof useSessionState>[17];
  cloudQuotaUntilRef: ReturnType<typeof useSessionState>[18];
  catalogProofRef: ReturnType<typeof useSessionState>[19];
};
