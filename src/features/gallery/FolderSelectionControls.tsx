import type { FolderRecord } from '../../services/folder-types';

type ActionMode = 'move' | 'rename' | 'delete' | 'details';
type HeaderProps = {
  position: 'header'; folder: FolderRecord; scopeName: string; hasParent: boolean; canMoveHere: boolean; grouping: boolean;
  onCancel: () => void; onBack: () => void; onMoveHere: () => void;
};
type ActionProps = { position: 'actions'; folder: FolderRecord; onGroup: () => void; onAction: (mode: ActionMode) => void };

function ActionIcon({ name }: { name: 'group' | ActionMode }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name === 'group' && <><path d="M3 7V5h7l2 2h9v13H3z"/><path d="M12 10v7m-3.5-3.5h7"/></>}
    {name === 'move' && <><path d="M3 7V5h7l2 2h9v13H3z"/><path d="M8 13h8m-3-3 3 3-3 3"/></>}
    {name === 'rename' && <><path d="m5 16 11-11 3 3L8 19l-4 1z"/><path d="M13 8l3 3"/></>}
    {name === 'delete' && <><path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></>}
    {name === 'details' && <><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/></>}
  </svg>;
}

/** Havana Cloud selection controls. Only explicit actions open existing sheets. */
export default function FolderSelectionControls(props: HeaderProps | ActionProps) {
  if (props.position === 'header') return <header className="folderSelectionHeader">
    <div className="folderSelectionTitle">
      <div><strong>{props.grouping ? 'Elegir álbum para agrupar' : 'Álbum seleccionado'}</strong><small>{props.folder.name}</small></div>
      <button type="button" onClick={props.onCancel}>Cancelar</button>
    </div>
    <div className="folderSelectionDestination">
      {props.hasParent && <button type="button" data-folder-parent-drop onClick={props.onBack}><span aria-hidden="true">↑</span> Atrás</button>}
      <span>{props.scopeName}</span>
      {props.canMoveHere && <button type="button" data-folder-current-drop onClick={props.onMoveHere}>Dejar aquí</button>}
    </div>
  </header>;
  const actions: {mode: ActionMode; label: string}[] = [
    {mode:'move',label:'Mover'}, {mode:'rename',label:'Renombrar'}, {mode:'delete',label:'Eliminar'}, {mode:'details',label:'Detalles'},
  ];
  return <nav className="folderSelectionDock" aria-label="Acciones del álbum seleccionado">
    <button type="button" onClick={props.onGroup}><ActionIcon name="group"/>Agrupar</button>
    {actions.map(({mode,label}) => <button type="button" key={mode} onClick={() => props.onAction(mode)}><ActionIcon name={mode}/>{label}</button>)}
  </nav>;
}
