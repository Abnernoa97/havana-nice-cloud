import { useState, type FormEvent } from 'react';
import type { FolderRecord } from '../../services/folder-types';
import type { MediaRecord } from '../../services/media-types';
import type { AudioFolder, AudioFolderChanges } from './audio-folders';
import AudioCoverPicker from './AudioCoverPicker';

type Mode = 'details' | 'rename' | 'move' | 'delete' | 'cover';

/** One accessible three-dot action sheet; the parent owns mutations and Back history. */
export default function AudioFolderActions({
  folder, folders, galleryFolders, galleryMedia, busy, error,
  onSave, onDelete, onClose, onClearError,
}: {
  folder: AudioFolder;
  folders: AudioFolder[];
  galleryFolders: FolderRecord[];
  galleryMedia: MediaRecord[];
  busy: boolean;
  error: string;
  onSave: (changes: AudioFolderChanges) => void;
  onDelete: () => void;
  onClose: () => void;
  onClearError: () => void;
}) {
  const [mode, setMode] = useState<Mode>('details');
  const [name, setName] = useState(folder.name);
  const blocked = new Set([folder.key]);
  let changed = true;
  while (changed) {
    changed = false;
    folders.forEach(entry => {
      if (entry.parentKey && blocked.has(entry.parentKey) && !blocked.has(entry.key)) {
        blocked.add(entry.key);
        changed = true;
      }
    });
  }
  const displayPath = (key: string): string => {
    const names: string[] = [];
    const visited = new Set<string>();
    let cursor: string | null = key;
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      const entry: AudioFolder | undefined = folders.find(item => item.key === cursor);
      if (!entry) break;
      names.unshift(entry.name);
      cursor = entry.parentKey ?? null;
    }
    return 'AUDIO / ' + names.join(' / ');
  };
  const show = (next: Mode) => {
    onClearError();
    setMode(next);
  };
  const rename = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed) onSave({ name: trimmed });
  };

  return (
    <div className="hnAudioFolderBackdrop" role="dialog" aria-modal="true"
      aria-label={'Opciones de ' + folder.name}
      onPointerDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <div className="hnAudioFolderSheet">
        <div className="hnAudioFolderSheetHeader">
          <div>
            <strong>{folder.name}</strong>
            <small>{displayPath(folder.key)}</small>
          </div>
          <button type="button" disabled={busy} aria-label="Cerrar opciones" onClick={onClose}>×</button>
        </div>

        {mode === 'details' && (
          <div className="hnAudioFolderActionList">
            <button type="button" disabled={busy} onClick={() => { setName(folder.name); show('rename'); }}>
              CAMBIAR NOMBRE</button>
            <button type="button" disabled={busy} onClick={() => show('move')}>
              MOVER A OTRA CARPETA</button>
            <button type="button" disabled={busy} onClick={() => show('cover')}>
              ELEGIR PORTADA</button>
            {folder.coverMediaKey && (
              <button type="button" disabled={busy} onClick={() => onSave({ coverMediaKey: null })}>
                QUITAR PORTADA</button>
            )}
            <button type="button" className="hnAudioFolderDanger" disabled={busy}
              onClick={() => show('delete')}>BORRAR CARPETA</button>
          </div>
        )}

        {mode === 'rename' && (
          <form className="hnAudioFolderRename" onSubmit={rename}>
            <label htmlFor="hn-audio-folder-rename">NOMBRE DE LA CARPETA</label>
            <input id="hn-audio-folder-rename" autoFocus value={name} maxLength={64}
              onChange={event => setName(event.target.value)} disabled={busy} required />
            <div className="hnAudioFolderSheetButtons">
              <button type="button" disabled={busy} onClick={() => show('details')}>CANCELAR</button>
              <button type="submit" disabled={busy || !name.trim()}>
                {busy ? 'GUARDANDO…' : 'GUARDAR'}</button>
            </div>
          </form>
        )}

        {mode === 'move' && (
          <div className="hnAudioFolderMove">
            <div className="hnAudioFolderSheetSubhead">
              <button type="button" disabled={busy} onClick={() => show('details')} aria-label="Volver">‹</button>
              <strong>Elegir nueva ubicación</strong>
            </div>
            <div className="hnAudioFolderDestinations">
              <button type="button" disabled={busy || (folder.parentKey ?? null) === null}
                onClick={() => onSave({ parentKey: null })}>▣ &nbsp; AUDIO / RAÍZ</button>
              {folders.filter(entry => !blocked.has(entry.key)).map(entry => (
                <button type="button" key={entry.key}
                  disabled={busy || (folder.parentKey ?? null) === entry.key}
                  onClick={() => onSave({ parentKey: entry.key })}>
                  ▣ &nbsp; {displayPath(entry.key)}
                </button>
              ))}
            </div>
          </div>
        )}

        {mode === 'cover' && (
          <AudioCoverPicker folders={galleryFolders} media={galleryMedia}
            busy={busy} selectedKey={folder.coverMediaKey ?? null}
            onChoose={key => onSave({ coverMediaKey: key })}
            onBack={() => show('details')} />
        )}

        {mode === 'delete' && (
          <div className="hnAudioFolderDelete">
            <strong>¿Borrar “{folder.name}”?</strong>
            <p>La carpeta y sus subcarpetas se eliminarán. Todos los audios
              quedarán guardados en la carpeta superior. Ningún audio se borra de Google Drive.</p>
            <div className="hnAudioFolderSheetButtons">
              <button type="button" disabled={busy} onClick={() => show('details')}>CANCELAR</button>
              <button type="button" className="hnAudioFolderDanger" disabled={busy}
                onClick={onDelete}>{busy ? 'BORRANDO…' : 'BORRAR CARPETA'}</button>
            </div>
          </div>
        )}

        {error && <p role="alert" className="hnAudioFolderActionError">{error}</p>}
        {busy && <p role="status" className="hnAudioFolderActionBusy">GUARDANDO CAMBIOS…</p>}
      </div>
    </div>
  );
}
