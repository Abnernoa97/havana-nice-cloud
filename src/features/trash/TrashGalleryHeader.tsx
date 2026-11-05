/** Trash layout only: App owns selection, navigation and all destructive actions. */
interface TrashGalleryHeaderProps {
  selectedCount: number;
  itemCount: number;
  busy: boolean;
  menuOpen: boolean;
  viewDensity: number;
  onCancelSelection: () => void;
  onSelectAll: () => void;
  onRestore: () => void;
  onDelete: () => void;
  onBack: () => void;
  onEmpty: () => void;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onDensityChange: (value: 0 | 1 | 2 | 3) => void;
}
export default function TrashGalleryHeader({
  selectedCount, itemCount, busy, menuOpen, viewDensity,
  onCancelSelection, onSelectAll, onRestore, onDelete, onBack,
  onEmpty, onToggleMenu, onCloseMenu, onDensityChange,
}: TrashGalleryHeaderProps) {
  return (
    <header className="trashGalleryHeader">
      {selectedCount > 0 ? (
        <div className="gallerySelectionHeader trashSelectionHeader">
          <button className="gallerySelectionClose" onClick={onCancelSelection} aria-label="Cancelar selección">×</button>
          <strong>{selectedCount}</strong>
          <div className="gallerySelectionActions">
            <button className="trashSelectAllAction" onClick={onSelectAll} disabled={busy || selectedCount === itemCount} aria-label="Seleccionar todos los archivos de la Papelera">TODO</button>
            <button className="trashRestoreAction" onClick={onRestore} disabled={busy}>RESTAURAR</button>
            <button className="galleryDeleteAction" onClick={onDelete} disabled={busy}>BORRAR</button>
          </div>
        </div>
      ) : (
        <div className="galleryTitleRow trashTitleRow">
          <button className="galleryBack" onClick={onBack} aria-label="Volver a Perfil">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4.5 7.5 12 15 19.5" /></svg>
          </button>
          <div className="trashTitleText"><h1>Papelera</h1><small>{itemCount} archivo{itemCount === 1 ? '' : 's'}</small></div>
          <div className="galleryHeaderActions">
            {itemCount > 0 && <button className="trashEmptyHeaderAction" onClick={onEmpty} disabled={busy}>VACIAR</button>}
            <button onClick={onToggleMenu} aria-label="Opciones de vista" title="Opciones de vista">⋮</button>
          </div>
        </div>
      )}
      {selectedCount === 0 && menuOpen && (
        <>
          <button type="button" className="contextMenuDismissLayer" aria-label="Cerrar opciones de vista" onClick={onCloseMenu} />
          <div className="galleryViewMenu trashViewMenu" role="menu" aria-label="Vista de Papelera">
            {(['Lista','Grande','Mediana','Pequeña'] as const).map((label,density) => (
              <button key={density} className={viewDensity === density ? 'active' : ''} onClick={() => onDensityChange(density as 0 | 1 | 2 | 3)}>
                <span>{label}</span><i aria-hidden="true">{viewDensity === density ? '✓' : ''}</i>
              </button>
            ))}
          </div>
        </>
      )}
    </header>
  );
}
