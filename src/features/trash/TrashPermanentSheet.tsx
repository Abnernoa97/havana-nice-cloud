import { formatReclaimableSpace } from '../../services/media-utilities';

/** One irreversible-delete confirmation, all actual mutation/network work remains in App. */
export default function TrashPermanentSheet({
  count, reclaimableBytes, busy, onClose, onConfirm,
}: {
  count: number;
  reclaimableBytes: number;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
}) {
  return (
    <div className="trashPermanentBackdrop" role="dialog" aria-modal="true">
      <div className="trashPermanentSheet">
        <div className="deleteMediaHandle" aria-hidden="true" />
        <h2>{count === 1 ? '¿Eliminar definitivamente?' : `¿Eliminar ${count} archivos definitivamente?`}</h2>
        <p>Se borrarán de su almacenamiento original y ya no podrán restaurarse.</p>
        <div className="trashReclaimAmount"><span>ESPACIO ESTIMADO A LIBERAR</span><strong>{formatReclaimableSpace(reclaimableBytes)}</strong></div>
        <div className="deleteMediaActions">
          <button onClick={() => !busy && onClose()} disabled={busy}>CANCELAR</button>
          <button className="danger" onClick={() => void onConfirm()} disabled={busy}>
            {busy ? 'BORRANDO…' : 'BORRAR DEFINITIVAMENTE'}
          </button>
        </div>
      </div>
    </div>
  );
}
