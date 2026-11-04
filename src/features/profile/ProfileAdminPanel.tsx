import type { GoogleAccount } from '../../services/drive-types';
import type { DuplicateGroup, DuplicateScanResponse } from '../../services/duplicate-types';
import type { MediaRecord } from '../../services/media-types';
import { formatFileSize, formatReclaimableSpace } from '../../services/media-utilities';
import DriveSyncRow from '../drive/DriveSyncRow';

/** One real profile administration panel; delegated Drive, Trash and Duplicates actions. */
export default function ProfileAdminPanel({
  duplicateBusy, duplicateScan, duplicateGroups, trashItems,
  driveSyncing, driveSyncText, googleAccounts, onDuplicates, onTrash, onSyncDrive,
}: {
  duplicateBusy: boolean;
  duplicateScan: DuplicateScanResponse | null;
  duplicateGroups: DuplicateGroup[];
  trashItems: MediaRecord[];
  driveSyncing: boolean;
  driveSyncText: string;
  googleAccounts: GoogleAccount[];
  onDuplicates: () => void;
  onTrash: () => void;
  onSyncDrive: () => void;
}) {
  return (
                <section className="galaxyProfileSection">
                  <h2>Administración</h2>
                  <div className="galaxySettingsCard">
                    <button
                      className="galaxySettingsRow"
                      onClick={onDuplicates}
                    >
                      <span className="galaxySettingsIcon duplicates">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <rect x="7" y="7" width="11" height="11" rx="2" />
                          <path d="M5 15H4a2 2 0 0 1-2-2V5a3 3 0 0 1 3-3h8a2 2 0 0 1 2 2v1" />
                        </svg>
                      </span>
                      <span className="galaxySettingsText">
                        <b>Duplicados</b>
                        <small>
                          {duplicateBusy && !duplicateScan
                            ? 'Analizando en segundo plano…'
                            : duplicateGroups.length
                              ? `${duplicateGroups.length} grupo${duplicateGroups.length === 1 ? '' : 's'} · liberar ${formatReclaimableSpace(duplicateScan?.reclaimableBytes ?? duplicateGroups.reduce((sum, group) => sum + group.reclaimableBytes, 0))}`
                              : duplicateScan?.remaining
                                ? `Analizando · ${duplicateScan.remaining} pendientes`
                                : 'Sin duplicados exactos'}
                        </small>
                      </span>
                      <span className="galaxySettingsChevron">›</span>
                    </button>
                    <button className="galaxySettingsRow" onClick={onTrash}>
                      <span className="galaxySettingsIcon trash">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 9v8M12 9v8M16 9v8" /><path d="M5 6h14M9 6l1-2h4l1 2M7 6l1 14h8l1-14" /></svg>
                      </span>
                      <span className="galaxySettingsText">
                        <b>Papelera</b>
                        <small>{trashItems.length ? `${trashItems.length} archivo${trashItems.length === 1 ? '' : 's'} · ${formatFileSize(trashItems.reduce((sum, item) => sum + item.size, 0))}` : 'Sin archivos'}</small>
                      </span>
                      <span className="galaxySettingsChevron">›</span>
                    </button>
                    <DriveSyncRow
                      googleAccounts={googleAccounts}
                      driveSyncing={driveSyncing}
                      driveSyncText={driveSyncText}
                      onSync={onSyncDrive}
                    />

                                        <div className="galaxySettingsRow static">
                      <span className="galaxySettingsIcon cloud">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18h10a4 4 0 0 0 .7-7.94A6 6 0 0 0 6.2 8.9 4.5 4.5 0 0 0 7 18Z" /></svg>
                      </span>
                      <span className="galaxySettingsText"><b>Cuentas conectadas</b><small>{googleAccounts.length} Google Drive</small></span>
                    </div>
                  </div>
                </section>
  );
}
