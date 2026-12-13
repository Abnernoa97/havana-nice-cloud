import { formatFileSize, formatReclaimableSpace } from '../../services/media-utilities';
import type { FolderRecord } from '../../services/folder-types';
import type { DuplicateGroup, DuplicateScanResponse } from '../../services/duplicate-types';

/** One duplicate review screen. Selection and Drive trash mutations remain owned by App. */
export default function DuplicatesScreen({
  duplicateBusy, duplicateGroups, duplicateScan, duplicateKeepKeys,
  duplicateCleaningGroupId, folders, onBack, onRefresh, onChooseKeep, onMoveCopiesToTrash,
}: {
  duplicateBusy: boolean;
  duplicateGroups: DuplicateGroup[];
  duplicateScan: DuplicateScanResponse | null;
  duplicateKeepKeys: Record<string, string>;
  duplicateCleaningGroupId: string | null;
  folders: FolderRecord[];
  onBack: () => void;
  onRefresh: () => void | Promise<void>;
  onChooseKeep: (groupId: string, itemKey: string) => void;
  onMoveCopiesToTrash: (group: DuplicateGroup) => void | Promise<void>;
}) {
  return (
              <section className="duplicateCenter" aria-label="Duplicados">
                <header className="duplicateCenterHeader">
                  <button
                    className="galleryBack"
                    onClick={() => onBack()}
                    aria-label="Volver a Perfil"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M15 4.5 7.5 12 15 19.5" />
                    </svg>
                  </button>
                  <div>
                    <h1>Duplicados</h1>
                    <small>ANÁLISIS INTELIGENTE · EXACTOS</small>
                  </div>
                  <button
                    className="duplicateRefresh"
                    onClick={() => void onRefresh()}
                    disabled={duplicateBusy}
                  >
                    {duplicateBusy ? '…' : duplicateScan ? 'ACTUALIZAR' : 'ANALIZAR'}
                  </button>
                </header>

                <section className="duplicateSummaryCard">
                  <small>ESPACIO RECUPERABLE</small>
                  <strong>{formatReclaimableSpace(duplicateScan?.reclaimableBytes ?? duplicateGroups.reduce((sum, group) => sum + group.reclaimableBytes, 0))}</strong>
                  <p>
                    {duplicateScan
                      ? `${duplicateScan.checked} de ${duplicateScan.total} archivos analizados${duplicateScan.remaining ? ` · ${duplicateScan.remaining} pendientes` : ''}`
                      : 'Pulsa ANALIZAR para comprobar duplicados.'}
                  </p>
                  <div className="duplicateEngineStatus">
                    <span className="readyDot" />
                    <span>Comparación exacta · Google Drive y Drime Cloud</span>
                  </div>
                </section>

                {duplicateGroups.length ? (
                  <div className="duplicateGroupList">
                    {duplicateGroups.map((group, groupIndex) => {
                      const keepKey = duplicateKeepKeys[group.id] || group.items[0]?.key;
                      const copiesToTrash = group.items.filter((item) => item.key !== keepKey);
                      const reclaimable = copiesToTrash.reduce((sum, item) => sum + item.size, 0);
                      const cleaning = duplicateCleaningGroupId === group.id;

                      return (
                        <article className="duplicateGroupCard" key={group.id}>
                          <div className="duplicateGroupTop">
                            <div>
                              <small>GRUPO {groupIndex + 1}</small>
                              <b>{group.count} copias exactas</b>
                            </div>
                            <span>{formatReclaimableSpace(reclaimable)}</span>
                          </div>

                          <div className="duplicateCopies">
                            {group.items.map((item) => {
                              const keeping = item.key === keepKey;
                              const folderName = item.folderKey
                                ? folders.find((folder) => folder.key === item.folderKey)?.name || 'Álbum'
                                : 'RAÍZ';

                              return (
                                <button
                                  className={`duplicateCopyRow ${keeping ? 'keeping' : ''}`}
                                  key={item.key}
                                  onClick={() => onChooseKeep(group.id, item.key)}
                                  disabled={cleaning}
                                >
                                  <span className="duplicateThumb">
                                    <img
                                      src={`/api/media/${encodeURIComponent(item.key)}/thumbnail`}
                                      alt=""
                                      loading="lazy"
                                      decoding="async"
                                    />
                                    {item.mimeType.startsWith('video/') && <i>▶</i>}
                                  </span>
                                  <span className="duplicateCopyMeta">
                                    <b>{item.name}</b>
                                    <small>{formatFileSize(item.size)} · {folderName}</small>
                                    <small>{item.storageProvider === 'drime' || item.accountId.startsWith('drime:') ? 'Drime Cloud' : 'Google Drive · ' + item.accountEmail}</small>
                                  </span>
                                  <span className={`duplicateKeepBadge ${keeping ? 'active' : ''}`}>
                                    {keeping ? 'CONSERVAR' : 'COPIA'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <button
                            className="duplicateTrashCopies"
                            onClick={() => void onMoveCopiesToTrash(group)}
                            disabled={cleaning || !copiesToTrash.length}
                          >
                            {cleaning
                              ? 'MOVIENDO A PAPELERA…'
                              : `ENVIAR ${copiesToTrash.length} COPIA${copiesToTrash.length === 1 ? '' : 'S'} A PAPELERA`}
                          </button>
                          <small className="duplicateSafetyNote">
                            Nada se elimina definitivamente. Puedes restaurarlo desde Papelera.
                          </small>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <section className="duplicateEmpty">
                    <span>✓</span>
                    <h2>{duplicateBusy ? 'Analizando…' : !duplicateScan ? 'Análisis pendiente' : duplicateScan.remaining ? 'Análisis parcial' : 'Todo limpio'}</h2>
                    <p>
                      {duplicateBusy
                        ? 'Revisando huellas digitales sin detener la galería.'
                        : !duplicateScan ? 'El análisis solo comienza cuando lo solicitas.' : 'No encontramos copias exactas entre los archivos analizados.'}
                    </p>
                  </section>
                )}
              </section>

  );
}
