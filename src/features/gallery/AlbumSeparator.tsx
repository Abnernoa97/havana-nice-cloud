import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { albumSeparatorSlotAtPoint, type AlbumSeparatorRecord } from './album-separators';

interface DragPosition { pointer: number; x: number; y: number; startY: number; startX: number }

/** No catalog changes until the gesture finishes; the temporary line is isolated
 * from gallery tile reconciliation and does not fetch previews. */
export default function AlbumSeparator({ separator, slot, count, onMove, onRemove }: {
  separator: AlbumSeparatorRecord;
  slot: number;
  count: number;
  onMove: (id: string, slot: number) => void;
  onRemove: (id: string) => void;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragPosition | null>(null);
  const frame = useRef<number | null>(null);
  const [ghostY, setGhostY] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);

  function stopScroll() {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }
  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  function scrollWhileDragging() {
    const current = drag.current;
    if (!current) { frame.current = null; return; }
    const edge = 96;
    const distance = current.y < edge ? -Math.ceil((edge - current.y) / 5)
      : current.y > window.innerHeight - edge ? Math.ceil((current.y - window.innerHeight + edge) / 5) : 0;
    if (distance) window.scrollBy(0, distance);
    frame.current = requestAnimationFrame(scrollWhileDragging);
  }

  function start(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, startY: event.clientY, startX: event.clientX };
    setGhostY(event.clientY);
    frame.current = requestAnimationFrame(scrollWhileDragging);
  }

  function finish(event: PointerEvent<HTMLButtonElement>, commit: boolean) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    event.stopPropagation();
    drag.current = null;
    stopScroll();
    setGhostY(null);
    if (!commit) return;
    if (Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 6) {
      setEditing(previous => !previous);
      return;
    }
    const grid = rowRef.current?.closest('.contentCollection');
    if (!grid) return;
    const tiles = Array.from(grid.querySelectorAll<HTMLElement>('[data-folder-key]'), tile => tile.getBoundingClientRect());
    onMove(separator.id, albumSeparatorSlotAtPoint(tiles, event.clientX, event.clientY));
  }

  return (
    <div className="albumSeparator" ref={rowRef} onTouchStart={event => event.stopPropagation()} onTouchMove={event => event.stopPropagation()} onTouchEnd={event => event.stopPropagation()} onTouchCancel={event => event.stopPropagation()}>
      <button type="button" className="albumSeparatorHandle" aria-label="Mover separador; toca para ver opciones"
        onPointerDown={start}
        onPointerMove={event => {
          if (drag.current?.pointer !== event.pointerId) return;
          drag.current.x = event.clientX;
          drag.current.y = event.clientY;
          setGhostY(event.clientY);
        }}
        onPointerUp={event => finish(event, true)}
        onPointerCancel={event => finish(event, false)}
        onLostPointerCapture={event => finish(event, false)}
        onClick={event => { if (event.detail === 0) setEditing(previous => !previous); }}
        onKeyDown={event => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          onMove(separator.id, slot + (event.key === 'ArrowUp' ? -1 : 1));
        }}
      ><span aria-hidden="true" /></button>
      {editing && <div className="albumSeparatorActions">
        <button type="button" disabled={slot === 0} onClick={() => onMove(separator.id, slot - 1)} aria-label="Subir separador">↑</button>
        <button type="button" disabled={slot === count} onClick={() => onMove(separator.id, slot + 1)} aria-label="Bajar separador">↓</button>
        <button type="button" onClick={() => onRemove(separator.id)} aria-label="Eliminar separador">×</button>
      </div>}
      {ghostY !== null && <span className="albumSeparatorGhost" style={{ top: ghostY }} aria-hidden="true" />}
    </div>
  );
}
