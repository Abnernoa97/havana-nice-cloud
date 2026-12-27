import type { FolderRecord } from '../../services/folder-types';
import GallerySearchBar from './GallerySearchBar';
import GalleryViewMenu from './GalleryViewMenu';
import CloudLibraryTabs from '../../components/common/CloudLibraryTabs';

interface GalleryToolbarProps {
  selectedCount: number;
  currentFolder: FolderRecord | null;
  searchOpen: boolean;
  menuOpen: boolean;
  search: string;
  density: 0 | 1 | 2 | 3;
  onCancelSelection: () => void;
  onDownload: () => void;
  onMove: () => void;
  onDelete: () => void;
  onBackFolder: () => void;
  onToggleSearch: () => void;
  onToggleMenu: () => void;
  onSearchChange: (value: string) => void;
  onSearchClear: () => void;
  onChangeDensity: (density: 0 | 1 | 2 | 3) => void;
  onCloseMenu: () => void;
  onBooks: () => void;
  onAddSeparator?: () => void;
}

/** One owner for Gallery title/selection/search/view controls.
 * Keeps navigation, data mutations and selection state in App.
 */
export default function GalleryToolbar({
  selectedCount, currentFolder, searchOpen, menuOpen, search, density,
  onCancelSelection, onDownload, onMove, onDelete, onBackFolder,
  onToggleSearch, onToggleMenu, onSearchChange, onSearchClear,
  onChangeDensity, onCloseMenu, onBooks, onAddSeparator,
}: GalleryToolbarProps) {
  return (
    <header className="galleryHeader">
      {selectedCount > 0 && (
        <div className="gallerySelectionHeader">
          <button className="gallerySelectionClose" onClick={onCancelSelection} aria-label="Cancelar selección">×</button>
          <strong>{selectedCount}</strong>
          <div className="gallerySelectionActions">
            <button className="galleryDownloadAction" onClick={onDownload} aria-label="Descargar archivos seleccionados">DESCARGAR</button>
            <button className="galleryMoveAction" onClick={onMove} aria-label="Mover archivos seleccionados">MOVER</button>
            <button className="galleryDeleteAction" onClick={onDelete} aria-label="Borrar archivos seleccionados">BORRAR</button>
          </div>
        </div>
      )}
      <div className={`galleryTitleRow ${selectedCount ? 'selectionHidden' : ''}`}>
        {currentFolder ? (
          <>
            <button className="galleryBack" onClick={onBackFolder} aria-label="Volver a la carpeta anterior">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4.5 7.5 12 15 19.5" /></svg>
            </button>
            <h1 key={currentFolder.key}>{currentFolder.name}</h1>
          </>
        ) : <CloudLibraryTabs active="albums" onBooks={onBooks} />}
        <div className="galleryHeaderActions">
          <button onClick={onToggleSearch} aria-label="Buscar" title="Buscar">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
          </button>
          <button className="galleryMore" onClick={onToggleMenu} aria-label="Opciones de vista" title="Opciones de vista">⋮</button>
        </div>
      </div>
      {selectedCount === 0 && searchOpen && (
        <GallerySearchBar value={search} placeholder={currentFolder ? 'Buscar en ' + currentFolder.name : 'Buscar álbum o archivo'} onChange={onSearchChange} onClear={onSearchClear} />
      )}
      {selectedCount === 0 && menuOpen && (
        <GalleryViewMenu density={density} onChange={onChangeDensity} onClose={onCloseMenu} onAddSeparator={onAddSeparator} />
      )}
    </header>
  );
}
