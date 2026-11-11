/** Shared visual-gallery/AUDIO selection-move sheet. Storage actions stay separate. */
export default function MoveMediaSheet<TFolder extends { key: string; name: string }>({
  folders, selectedCount, currentFolderKey, movingMedia, folderDisplayPath, onMove, onClose,
  title = 'Mover a álbum', rootLabel = 'Álbumes',
}: {
  folders: TFolder[];
  selectedCount: number;
  currentFolderKey: string | null;
  movingMedia: boolean;
  folderDisplayPath: (folder: TFolder) => string;
  onMove: (folderKey: string | null) => void | Promise<void>;
  onClose: () => void;
  title?: string;
  rootLabel?: string;
}) {
  return (
        <div
          className="moveSheetBackdrop"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={() => !movingMedia && onClose()}
        >
          <div className="moveSheet" onClick={(event) => event.stopPropagation()}>
            <div className="moveSheetHandle" aria-hidden="true" />
            <div className="moveSheetHeader">
              <div>
                <strong>{title}</strong>
                <small>
                  {selectedCount} seleccionado{selectedCount === 1 ? '' : 's'}
                </small>
              </div>
              <button
                onClick={() => onClose()}
                disabled={movingMedia}
                aria-label="Cerrar"
              >
                ×
              </button>
            </div>

            <div className="moveTargets">
              <button
                className={currentFolderKey === null ? 'current' : ''}
                onClick={() => void onMove(null)}
                disabled={movingMedia || currentFolderKey === null}
              >
                <span className="moveFolderIcon" aria-hidden="true" />
                <span>
                  <b>{rootLabel}</b>
                  <small>Raíz</small>
                </span>
              </button>

              {folders.map((folder) => (
                <button
                  key={folder.key}
                  className={currentFolderKey === folder.key ? 'current' : ''}
                  onClick={() => void onMove(folder.key)}
                  disabled={movingMedia || currentFolderKey === folder.key}
                >
                  <span className="moveFolderIcon" aria-hidden="true" />
                  <span>
                    <b>{folder.name}</b>
                    <small>{folderDisplayPath(folder)}</small>
                  </span>
                </button>
              ))}
            </div>

            {movingMedia && <div className="moveProgress">MOVIENDO…</div>}
          </div>
        </div>

  );
}
