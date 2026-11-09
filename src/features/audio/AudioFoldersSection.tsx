import { useEffect, useRef, useState } from 'react';
import { createAudioFolder, listAudioFolders, type AudioFolder } from './audio-folders';

/**
 * Only AUDIO folder metadata belongs here: listing and creating folders.
 * No MP3 moving, Drive requests, gallery folders or offline state.
 */
export default function AudioFoldersSection() {
  const savingRef = useRef(false);
  const [folders, setFolders] = useState<AudioFolder[]>([]);
  const [loading, setLoading] = useState(true);
  const [editorOpen, setEditorOpen] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    listAudioFolders()
      .then(list => { if (active) setFolders(list); })
      .catch(() => { if (active) setError('No se pudieron cargar las carpetas.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const saveFolder = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await createAudioFolder(folderName.trim());
      setFolders(current => [...current.filter(folder => folder.key !== result.folder.key), result.folder]
        .sort((a, b) => a.name.localeCompare(b.name, 'es')));
      setMessage(result.created ? 'Carpeta creada correctamente.' : 'Esta carpeta ya existía.');
      setFolderName('');
      setEditorOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar la carpeta.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <section className="hnAudioFolders" aria-label="Carpetas de AUDIO">
      <div className="hnAudioFoldersHeading">
        <h2>Carpetas</h2>
        <button
          type="button"
          className="hnAudioFoldersAdd"
          disabled={saving}
          onClick={() => { setEditorOpen(true); setError(''); setMessage(''); }}
        >
          + Nueva carpeta
        </button>
      </div>
      {editorOpen && (
        <form className="hnAudioFolderForm" onSubmit={event => { event.preventDefault(); void saveFolder(); }}>
          <label htmlFor="hn-audio-folder-name">Nombre de la carpeta</label>
          <input
            id="hn-audio-folder-name"
            type="text"
            maxLength={64}
            autoComplete="off"
            required
            placeholder="Ej. Repertorio"
            value={folderName}
            disabled={saving}
            onChange={event => setFolderName(event.target.value)}
          />
          <div className="hnAudioFolderFormActions">
            <button type="submit" disabled={saving || !folderName.trim()}>
              {saving ? 'GUARDANDO…' : 'GUARDAR'}
            </button>
            <button type="button" disabled={saving}
              onClick={() => { setEditorOpen(false); setFolderName(''); setError(''); }}>
              CANCELAR
            </button>
          </div>
        </form>
      )}
      {message && <p className="hnAudioFolderMessage" role="status">{message}</p>}
      {error && <p className="hnAudioFolderError" role="alert">{error}</p>}
      {loading ? (
        <p className="hnAudioFoldersHint" role="status">Cargando carpetas…</p>
      ) : folders.length ? (
        <ul className="hnAudioFoldersList">
          {folders.map(folder => (
            <li key={folder.key}>
              <span className="hnAudioFoldersIcon" aria-hidden="true">▣</span>
              <span>{folder.name}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hnAudioFoldersHint">Todavía no tienes carpetas de audio.</p>
      )}
      <p className="hnAudioFoldersHint">Crear carpetas no mueve tus MP3 existentes.</p>
    </section>
  );
}
