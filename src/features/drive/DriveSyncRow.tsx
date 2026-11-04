import type { GoogleAccount } from '../../services/drive-types';

/** One Drive synchronization entry. App owns scan sequencing and all HTTP calls. */
export default function DriveSyncRow({
  googleAccounts, driveSyncing, driveSyncText, onSync,
}: {
  googleAccounts: GoogleAccount[];
  driveSyncing: boolean;
  driveSyncText: string;
  onSync: () => void;
}) {
  return (
                    <button
                      className="galaxySettingsRow galaxySyncRow"
                      onClick={onSync}
                      disabled={driveSyncing || !googleAccounts.length}
                    >
                      <span className="galaxySettingsIcon sync">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M20 7v5h-5" />
                          <path d="M4 17v-5h5" />
                          <path d="M6.2 8.3A7 7 0 0 1 18.5 7L20 12" />
                          <path d="M17.8 15.7A7 7 0 0 1 5.5 17L4 12" />
                        </svg>
                      </span>
                      <span className="galaxySettingsText">
                        <b>{driveSyncing ? 'Sincronizando Google Drive…' : 'Sincronizar Google Drive'}</b>
                        <small>
                          {driveSyncText || (
                            googleAccounts.some((account) => !account.fullDriveAccess)
                              ? `${googleAccounts.filter((account) => account.fullDriveAccess).length} listas · ${googleAccounts.filter((account) => !account.fullDriveAccess).length} por autorizar`
                              : 'Buscar fotos y videos existentes en todas las cuentas'
                          )}
                        </small>
                      </span>
                      <span className="galaxySettingsChevron">{driveSyncing ? '…' : '›'}</span>
                    </button>
  );
}
