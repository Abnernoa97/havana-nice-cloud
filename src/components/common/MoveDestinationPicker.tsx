import { useMemo, useRef, useState } from 'react';
import { buildMoveDestinationIndex, moveDestinationTrail, canConfirmMoveDestination, type MoveDestinationFolder } from './move-destination';

const EMPTY_BLOCKED: ReadonlySet<string> = new Set();

/** Shared local destination navigator. Browsing never calls the mutation owner. */
export default function MoveDestinationPicker<T extends MoveDestinationFolder>({
  folders, currentParent, blocked = EMPTY_BLOCKED, rootLabel = 'Álbumes',
  busy, onConfirm, onCancel, compare,
}: {
  folders: readonly T[];
  currentParent: string | null;
  blocked?: ReadonlySet<string>;
  rootLabel?: string;
  busy: boolean;
  compare?: (a: T, b: T) => number;
  onConfirm: (key: string | null) => void | Promise<void>;
  onCancel: () => void;
}) {
  const [destination, setDestination] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submitLock = useRef(false);
  const index = useMemo(() => buildMoveDestinationIndex(folders, blocked, compare), [folders, blocked, compare]);
  const trail = moveDestinationTrail(index.byKey, destination);
  const current = destination === null ? null : index.byKey.get(destination);
  const children = trail === null ? [] : index.children.get(destination) ?? [];
  const disabled = busy || pending;
  const canMove = !disabled && canConfirmMoveDestination(index.byKey, destination, currentParent);
  const go = (key: string | null) => {
    if (!disabled && (key === null || index.byKey.has(key))) setDestination(key);
  };
  const back = () => {
    if (disabled) return;
    if (destination === null) onCancel();
    else go(current?.parentKey ?? null);
  };
  const confirm = async () => {
    if (submitLock.current || !canMove) return;
    submitLock.current = true;
    setPending(true);
    try { await onConfirm(destination); }
    finally { submitLock.current = false; setPending(false); }
  };

  return (
    <div className="moveDestinationPicker">
      <div className="moveDestinationHeading">
        <button type="button" className="moveDestinationBack" onClick={back} disabled={disabled}
          aria-label={destination === null ? 'Volver a opciones' : 'Subir un nivel'}>‹</button>
        <div className="moveDestinationLocation">
          <strong>Elegir ubicación</strong>
          <small>Abre una carpeta para navegar</small>
        </div>
      </div>
      <nav className="moveDestinationTrail" aria-label="Ruta de destino">
        <button type="button" disabled={disabled} onClick={() => go(null)}
          aria-current={destination === null ? 'location' : undefined}>{rootLabel}</button>
        {trail?.map(folder => (
          <button key={folder.key} type="button" disabled={disabled} onClick={() => go(folder.key)}
            aria-current={folder.key === destination ? 'location' : undefined}> / {folder.name}</button>
        ))}
      </nav>
      <div className="moveTargets moveDestinationList" key={destination ?? ''}>
        {children.map(folder => {
          const count = index.children.get(folder.key)?.length ?? 0;
          return (
            <button type="button" key={folder.key} disabled={disabled}
              className={folder.key === currentParent ? 'current' : ''}
              onClick={() => go(folder.key)} aria-label={'Abrir ' + folder.name}>
              <span className="moveFolderIcon" aria-hidden="true" />
              <span>
                <b>{folder.name}</b>
                <small>{count ? count + (count === 1 ? ' subcarpeta' : ' subcarpetas') : 'Sin subcarpetas'}{folder.key === currentParent ? ' · Ubicación actual' : ''}</small>
              </span>
              <span className="moveDestinationChevron" aria-hidden="true">›</span>
            </button>
          );
        })}
        {!children.length && <p className="moveDestinationEmpty" role="status">
          {trail === null ? 'Esta ubicación ya no está disponible. Vuelve a la raíz.' : 'No hay subcarpetas'}
        </p>}
      </div>
      <div className="moveDestinationFooter">
        <small>{trail === null ? 'Selecciona una ubicación válida' : current?.name ?? rootLabel}</small>
        <div className="moveDestinationButtons">
          <button type="button" disabled={disabled} onClick={onCancel}>Cancelar</button>
          <button type="button" disabled={!canMove} onClick={() => void confirm()}>
            {disabled ? 'Moviendo…' : 'Mover aquí'}
          </button>
        </div>
      </div>
    </div>
  );
}
