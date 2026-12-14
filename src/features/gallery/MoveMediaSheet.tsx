import MoveDestinationPicker from '../../components/common/MoveDestinationPicker';
import type { MoveDestinationFolder } from '../../components/common/move-destination';
import { compareFolderDisplayOrder } from './catalog';

/** Shared visual-gallery/AUDIO selection-move sheet. Storage actions stay separate. */
export default function MoveMediaSheet<TFolder extends MoveDestinationFolder>({
  folders, selectedCount, currentFolderKey, movingMedia, onMove, onClose,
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

            <MoveDestinationPicker folders={folders} currentParent={currentFolderKey} compare={compareFolderDisplayOrder}
              busy={movingMedia} rootLabel={rootLabel} onConfirm={onMove} onCancel={onClose} />
          </div>
        </div>

  );
}
