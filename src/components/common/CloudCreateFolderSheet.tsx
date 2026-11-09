import type { FormEventHandler } from 'react';

/** Only one create-album dialog. The submitting request and history are owned by App. */
export default function CreateFolderSheet({
  name, creating, onChange, onSubmit, onClose,
}: {
  name: string;
  creating: boolean;
  onChange: (value: string) => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
  onClose: () => void;
}) {
  return (
    <div
      className="backdrop createFolderBackdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Crear carpeta"
      onPointerDown={(event) => {
        if (event.target !== event.currentTarget) return;
        onClose();
      }}
    >
      <form
        className="modal folderModal samsungFolderModal"
        onSubmit={onSubmit}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <small>NUEVA CARPETA</small>
        <h2>Crear carpeta</h2>
        <input
          autoFocus
          type="text"
          placeholder="Nombre de la carpeta"
          value={name}
          onChange={(event) => onChange(event.target.value)}
          required
        />
        <button type="submit" disabled={creating || !name.trim()}>
          {creating ? 'CREANDO…' : 'CREAR'}
        </button>
        <button
          type="button"
          className="secondary"
          onClick={onClose}
        >
          CANCELAR
        </button>
      </form>
    </div>
  );
}
