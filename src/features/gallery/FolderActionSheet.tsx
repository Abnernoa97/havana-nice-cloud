import type { FolderRecord } from '../../services/folder-types';
import { formatFileSize } from '../../services/media-utilities';

type FolderActionMode = 'details' | 'rename' | 'move' | 'delete';

/** One canonical folder action sheet: original panels, classes and focus. No new history or API owner. */
export default function FolderActionSheet({
  folderAction, folderActionMode, folderBusy, folderRename, folders, stats,
  blockedTargets, folderDisplayPath, setFolderRename, setFolderActionMode,
  renameFolderAction, moveFolderAction, deleteFolderAction, onClose,
}: {
  folderAction: FolderRecord;
  folderActionMode: FolderActionMode;
  folderBusy: boolean;
  folderRename: string;
  folders: FolderRecord[];
  stats: { files: number; bytes: number; subfolders: number };
  blockedTargets: Set<string>;
  folderDisplayPath: (folder: FolderRecord) => string;
  setFolderRename: (name: string) => void;
  setFolderActionMode: (mode: FolderActionMode) => void;
  renameFolderAction: () => void | Promise<void>;
  moveFolderAction: (key: string | null) => void | Promise<void>;
  deleteFolderAction: () => void | Promise<void>;
  onClose: () => void;
}) {
  return (
          <div
            className="folderActionBackdrop"
            role="dialog"
            aria-modal="true"
            aria-label={'Opciones de ' + folderAction.name}
            onClick={() => !folderBusy && onClose()}
          >
            <div className="folderActionSheet" onClick={(event) => event.stopPropagation()}>
              <div className="folderActionHandle" aria-hidden="true" />

              <div className="folderActionTop">
                <span className="folderActionIcon" aria-hidden="true" />
                <div>
                  <strong>{folderAction.name}</strong>
                  <small>{folderDisplayPath(folderAction)}</small>
                </div>
                <button
                  className="folderActionClose"
                  onClick={() => onClose()}
                  disabled={folderBusy}
                  aria-label="Cerrar"
                >
                  ×
                </button>
              </div>

              {folderActionMode === 'details' && (
                <>
                  <div className="folderStats">
                    <div>
                      <span>ESPACIO USADO</span>
                      <b>{formatFileSize(stats.bytes)}</b>
                    </div>
                    <div>
                      <span>ARCHIVOS</span>
                      <b>{stats.files}</b>
                    </div>
                    <div>
                      <span>SUBÁLBUMES</span>
                      <b>{stats.subfolders}</b>
                    </div>
                  </div>

                  <div className="folderDetailLine">
                    <span>Creado</span>
                    <b>{new Date(folderAction.createdAt).toLocaleDateString('es-MX')}</b>
                  </div>

                  <div className="folderActionButtons">
                    <button
                      onClick={() => {
                        setFolderRename(folderAction.name);
                        setFolderActionMode('rename');
                      }}
                    >
                      RENOMBRAR
                    </button>
                    <button onClick={() => setFolderActionMode('move')}>
                      MOVER
                    </button>
                    <button
                      className="folderDeleteAction"
                      onClick={() => setFolderActionMode('delete')}
                    >
                      BORRAR
                    </button>
                  </div>
                </>
              )}

              {folderActionMode === 'rename' && (
                <div className="folderRenamePanel">
                  <label htmlFor="folder-rename-input">NOMBRE DEL ÁLBUM</label>
                  <input
                    id="folder-rename-input"
                    autoFocus
                    value={folderRename}
                    maxLength={120}
                    onChange={(event) => setFolderRename(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void renameFolderAction();
                    }}
                  />
                  <div>
                    <button
                      onClick={() => {
                        setFolderRename(folderAction.name);
                        setFolderActionMode('details');
                      }}
                      disabled={folderBusy}
                    >
                      CANCELAR
                    </button>
                    <button
                      className="primary"
                      onClick={() => void renameFolderAction()}
                      disabled={folderBusy || !folderRename.trim()}
                    >
                      {folderBusy ? 'GUARDANDO…' : 'GUARDAR'}
                    </button>
                  </div>
                </div>
              )}

              {folderActionMode === 'move' && (
                <div className="folderMovePanel">
                  <div className="folderMoveTitle">
                    <button
                      onClick={() => setFolderActionMode('details')}
                      disabled={folderBusy}
                      aria-label="Volver"
                    >
                      ‹
                    </button>
                    <div>
                      <strong>Mover álbum</strong>
                      <small>Elige una nueva ubicación</small>
                    </div>
                  </div>

                  <div className="folderMoveTargets">
                    <button
                      className={folderAction.parentKey === null ? 'current' : ''}
                      disabled={folderBusy || folderAction.parentKey === null}
                      onClick={() => void moveFolderAction(null)}
                    >
                      <span className="moveFolderIcon" aria-hidden="true" />
                      <span>
                        <b>Álbumes</b>
                        <small>Raíz</small>
                      </span>
                    </button>

                    {folders
                      .filter((target) => !blockedTargets.has(target.key))
                      .map((target) => (
                        <button
                          key={target.key}
                          className={folderAction.parentKey === target.key ? 'current' : ''}
                          disabled={folderBusy || folderAction.parentKey === target.key}
                          onClick={() => void moveFolderAction(target.key)}
                        >
                          <span className="moveFolderIcon" aria-hidden="true" />
                          <span>
                            <b>{target.name}</b>
                            <small>{folderDisplayPath(target)}</small>
                          </span>
                        </button>
                      ))}
                  </div>

                  {folderBusy && <div className="folderActionProgress">MOVIENDO…</div>}
                </div>
              )}

              {folderActionMode === 'delete' && (
                <div className="folderDeletePanel">
                  <strong>¿Borrar “{folderAction.name}”?</strong>
                  <p>
                    {stats.files > 0 || stats.subfolders > 0
                      ? `También se quitarán ${stats.subfolders} subálbum${stats.subfolders === 1 ? '' : 'es'} y ${stats.files} archivo${stats.files === 1 ? '' : 's'} de esta carpeta. Los archivos irán a Papelera.`
                      : 'La carpeta está vacía y se eliminará de HAVANA NICE CLOUD.'}
                  </p>
                  <div>
                    <button
                      onClick={() => setFolderActionMode('details')}
                      disabled={folderBusy}
                    >
                      CANCELAR
                    </button>
                    <button
                      className="danger"
                      onClick={() => void deleteFolderAction()}
                      disabled={folderBusy}
                    >
                      {folderBusy ? 'BORRANDO…' : 'BORRAR'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

  );
}
