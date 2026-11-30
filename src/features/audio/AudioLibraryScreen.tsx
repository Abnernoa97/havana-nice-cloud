import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import '../../styles/audio/library.css';
import { fetchAudioLibrary, formatAudioBytes, uploadAudioFile, type AudioItem } from './mp3-upload';
import { audioPlaybackUrl, describeAudioPlaybackFailure } from './mp3-playback';
import { createAudioFolder, listAudioFolders, updateAudioFolder, deleteAudioFolder, type AudioFolder, type AudioFolderChanges } from './audio-folders';
import AudioFoldersSection from './AudioFoldersSection';
import useAudioFolderDrag from './useAudioFolderDrag';
import { moveAudioToFolder } from './audio-move';
import GalleryPlusMenu from '../../components/common/CloudPlusMenu';
import CreateFolderSheet from '../../components/common/CloudCreateFolderSheet';
import type { FolderRecord } from '../../services/folder-types';
import type { MediaRecord } from '../../services/media-types';
import AudioFolderActions from './AudioFolderActions';
import AudioDetailsSheet from './AudioDetailsSheet';
import AudioTrashSheet from './AudioTrashSheet';
import MoveMediaSheet from '../gallery/MoveMediaSheet';
import DeleteMediaSheet from '../gallery/DeleteMediaSheet';
import {
  trashAudioFiles, listTrashedAudio, restoreAudioFiles, downloadAudioFiles,
} from './audio-file-actions';

/**
 * AUDIO uses the existing Álbumes interaction pattern:
 * folder tiles + one central + menu + the canonical create-folder sheet.
 * Records/Drive operations remain fully isolated from the visual gallery.
 */
export default function AudioLibraryScreen({
  onBack, currentFolderKey, onOpenFolder, menuOpen, onToggleMenu,
  onCreateRequested, createOpen, onCloseCreate,
  folderActionKey, onFolderActions, onCloseFolderActions, onFolderDeleted,
  galleryFolders, galleryMedia, googleAccounts, nativeAudioBanner, nativeAudioRevision = "", nativeAudioRemoteIds = [],
}: {
  onBack: () => void;
  currentFolderKey: string | null;
  onOpenFolder: (key: string) => void;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onCreateRequested: () => void;
  createOpen: boolean;
  onCloseCreate: () => void;
  folderActionKey: string | null;
  onFolderActions: (key: string) => void;
  onCloseFolderActions: () => void;
  onFolderDeleted: (deletedKeys: string[], parentKey: string | null) => void;
  galleryFolders: FolderRecord[];
  galleryMedia: MediaRecord[];
  googleAccounts: Array<{ id: string; displayName: string }>;
  nativeAudioBanner?: ReactNode;
  nativeAudioRevision?: string;
  nativeAudioRemoteIds?: string[];
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const folderBusyRef = useRef(false);
  const movingAudioRef = useRef(false);
  const folderActionBusyRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [items, setItems] = useState<AudioItem[]>([]);
  const [folders, setFolders] = useState<AudioFolder[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [movingAudio, setMovingAudio] = useState(false);
  const [progress, setProgress] = useState(0);
  const [resultMessage, setResultMessage] = useState('');
  const [error, setError] = useState('');
  const [folderName, setFolderName] = useState('');
  const [folderSaving, setFolderSaving] = useState(false);
  const [folderActionBusy, setFolderActionBusy] = useState(false);
  const [folderActionError, setFolderActionError] = useState('');
  const [selectedAudio, setSelectedAudio] = useState<AudioItem | null>(null);
  const [playing, setPlaying] = useState(false);
  const [playbackError, setPlaybackError] = useState('');
  const [selectedAudioKeys, setSelectedAudioKeys] = useState<string[]>([]);
  const [detailsItem, setDetailsItem] = useState<AudioItem | null>(null);
  const [moveSelectionOpen, setMoveSelectionOpen] = useState(false);
  const [confirmDeletion, setConfirmDeletion] = useState(false);
  const [deletingSelected, setDeletingSelected] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [trashLoading, setTrashLoading] = useState(false);
  const [trashBusy, setTrashBusy] = useState(false);
  const [trashError, setTrashError] = useState('');
  const [trashedItems, setTrashedItems] = useState<AudioItem[]>([]);
  const observedNativeAudioRevision = useRef(nativeAudioRevision);
  const nativeShell = Boolean(window.HavanaNativeUploads?.isAvailable?.());
  // Existing APKs lack this bridge method, so do not show a dead upload action.
  const nativeAudioPickerReady = !nativeShell ||
    window.HavanaNativeUploads?.supportsAudioPicker?.() === true;

  useEffect(() => {
    let active = true;
    // The two private AUDIO reads run concurrently, with one loading lifecycle.
    // Merge server snapshots with locally confirmed changes if a user uploads
    // or creates a folder before the initial requests finish.
    void Promise.allSettled([fetchAudioLibrary(), listAudioFolders()])
      .then(([audioResult, folderResult]) => {
        if (!active) return;
        if (audioResult.status === 'fulfilled') {
          setItems(current => {
            const merged = new Map(audioResult.value.map(item => [item.key, item]));
            current.forEach(item => merged.set(item.key, item));
            return [...merged.values()].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
          });
        }
        if (folderResult.status === 'fulfilled') {
          setFolders(current => {
            const merged = new Map(folderResult.value.map(folder => [folder.key, folder]));
            current.forEach(folder => merged.set(folder.key, folder));
            return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
          });
        }
        const failures = [
          audioResult.status === 'rejected' ? 'No se pudo cargar la biblioteca de audio.' : '',
          folderResult.status === 'rejected' ? 'No se pudieron cargar las carpetas de AUDIO.' : '',
        ].filter(Boolean);
        if (failures.length) setError(failures.join(' '));
        setLoading(false);
      });
    return () => { active = false; };
  }, []);

  // Only newly confirmed native audio requires a catalog read. The PWA upload
  // still uses its own confirmed response without a second request.
  const completedIdsRef = useRef(nativeAudioRemoteIds);
  completedIdsRef.current = nativeAudioRemoteIds;
  useEffect(() => {
    if (!nativeAudioRevision || observedNativeAudioRevision.current === nativeAudioRevision) return;
    observedNativeAudioRevision.current = nativeAudioRevision;
    const confirmed = new Set(completedIdsRef.current);
    if (!confirmed.size) return;
    let active = true;
    void fetchAudioLibrary().then(records => {
      if (!active) return;
      setItems(current => {
        const merged = new Map(current.map(item => [item.key, item]));
        records.filter(item => item.remoteId && confirmed.has(item.remoteId) && !item.trashedAt)
          .forEach(item => { if (!merged.has(item.key)) merged.set(item.key, item); });
        return [...merged.values()].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
      });
    }).catch(() => { if (active) setError("No se pudo actualizar AUDIO. Vuelve a abrir la biblioteca."); });
    return () => { active = false; };
  }, [nativeAudioRevision]);

  // Entering another folder never leaves a hidden song playing.
  useEffect(() => {
    audioRef.current?.pause();
    setSelectedAudio(null);
    setPlaying(false);
    setPlaybackError('');
    setSelectedAudioKeys([]);
    setDetailsItem(null);
    setMoveSelectionOpen(false);
    setConfirmDeletion(false);
  }, [currentFolderKey]);

  const currentFolder = folders.find(folder => folder.key === currentFolderKey);
  const visibleItems = items.filter(item => (item.folderKey ?? null) === currentFolderKey);
  const actionFolder = folderActionKey ? folders.find(folder => folder.key === folderActionKey) ?? null : null;

  const moveDraggedAudio = async (audioKey: string, destinationKey: string) => {
    if (movingAudioRef.current) return;
    const source = items.find(item => item.key === audioKey);
    const destination = folders.find(folder => folder.key === destinationKey);
    if (!source || !destination || (source.folderKey ?? null) === destinationKey) return;

    movingAudioRef.current = true;
    setMovingAudio(true);
    setError('');
    setResultMessage('');
    // Moving the selected track must not leave an invisible player running.
    if (selectedAudio?.key === audioKey) {
      audioRef.current?.pause();
      setSelectedAudio(null);
      setPlaying(false);
      setPlaybackError('');
    }
    // Just like Álbumes: update the screen immediately, then confirm or roll back.
    setItems(current => current.map(item =>
      item.key === audioKey ? { ...item, folderKey: destinationKey } : item,
    ));
    try {
      const confirmed = await moveAudioToFolder(audioKey, destinationKey);
      setItems(current => current.map(item => item.key === audioKey ? confirmed : item));
      setResultMessage(`Audio movido a ${destination.name}.`);
      setSelectedAudioKeys(current => current.filter(key => key !== audioKey));
    } catch (failure) {
      setItems(current => current.map(item =>
        item.key === audioKey && (item.folderKey ?? null) === destinationKey ? source : item,
      ));
      setError(failure instanceof Error ? failure.message : 'No se pudo mover el audio.');
    } finally {
      movingAudioRef.current = false;
      setMovingAudio(false);
    }
  };

  const audioDrag = useAudioFolderDrag(currentFolderKey, (audioKey, destinationKey) => {
    void moveDraggedAudio(audioKey, destinationKey);
  }, (key) => {
    // Long press selects immediately. Releasing without dragging never plays.
    setSelectedAudioKeys(current => current.includes(key) ? current : [...current, key]);
  });
  const folderPath: string[] = [];
  const visited = new Set<string>();
  let cursor = currentFolderKey;
  while (cursor && !visited.has(cursor)) {
    const folder = folders.find(entry => entry.key === cursor);
    if (!folder) break;
    visited.add(cursor);
    folderPath.unshift(folder.name);
    cursor = folder.parentKey ?? null;
  }

  const playItem = (item: AudioItem) => {
    const player = audioRef.current;
    if (!player) return;
    setPlaybackError('');
    if (selectedAudio?.key === item.key) {
      if (!player.paused) {
        player.pause();
        return;
      }
    } else {
      player.pause();
      player.src = audioPlaybackUrl(item.key);
      player.load();
      setSelectedAudio(item);
    }
    void player.play().catch(() => {
      setPlaying(false);
      setPlaybackError('No se pudo iniciar la reproducción. Pulsa Play nuevamente.');
    });
  };

  const selectedAudioFile = async (file: File) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setUploading(true);
    setProgress(0);
    setResultMessage('');
    setError('');
    try {
      const saved = await uploadAudioFile(file, setProgress, fetch, currentFolderKey);
      // The confirmed upload response is the authoritative AUDIO record.
      // No second catalog read and no duplicate row for resumed uploads.
      setItems(current => [saved, ...current.filter(item => item.key !== saved.key)]
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)));
      setResultMessage('Audio guardado en Google Drive.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo subir el audio.');
    } finally {
      busyRef.current = false;
      setUploading(false);
    }
  };

  const saveFolder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (folderBusyRef.current) return;
    folderBusyRef.current = true;
    setFolderSaving(true);
    setError('');
    try {
      const result = await createAudioFolder(folderName.trim(), fetch, currentFolderKey);
      setFolders(current => [...current.filter(folder => folder.key !== result.folder.key), result.folder]
        .sort((a, b) => a.name.localeCompare(b.name, 'es')));
      setFolderName('');
      onCloseCreate();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo crear la carpeta.');
    } finally {
      folderBusyRef.current = false;
      setFolderSaving(false);
    }
  };

  const saveAudioFolderAction = async (changes: AudioFolderChanges) => {
    const target = folders.find(folder => folder.key === folderActionKey);
    if (!target || folderActionBusyRef.current) return;
    folderActionBusyRef.current = true;
    setFolderActionBusy(true);
    setFolderActionError('');
    setError('');
    try {
      const saved = await updateAudioFolder(target.key, changes);
      setFolders(current => [...current.filter(folder => folder.key !== saved.key), saved]
        .sort((a, b) => a.name.localeCompare(b.name, 'es')));
      setResultMessage(changes.name !== undefined ? 'Nombre actualizado.'
        : changes.parentKey !== undefined ? 'Carpeta reubicada.'
        : changes.coverMediaKey === null ? 'Portada quitada.' : 'Portada actualizada.');
      onCloseFolderActions();
    } catch (failure) {
      setFolderActionError(failure instanceof Error ? failure.message : 'No se pudo actualizar la carpeta.');
    } finally {
      folderActionBusyRef.current = false;
      setFolderActionBusy(false);
    }
  };

  const deleteAudioFolderAction = async () => {
    const target = folders.find(folder => folder.key === folderActionKey);
    if (!target || folderActionBusyRef.current) return;
    folderActionBusyRef.current = true;
    setFolderActionBusy(true);
    setFolderActionError('');
    setError('');
    try {
      await deleteAudioFolder(target.key);
      // Reflect the server's confirmed metadata-only deletion without a
      // second catalog read or physical Drive writes.
      const descendants = new Set<string>([target.key]);
      let changed = true;
      while (changed) {
        changed = false;
        folders.forEach(folder => {
          if (folder.parentKey && descendants.has(folder.parentKey) && !descendants.has(folder.key)) {
            descendants.add(folder.key);
            changed = true;
          }
        });
      }
      const parentKey = target.parentKey ?? null;
      setFolders(current => current.filter(folder => !descendants.has(folder.key)));
      setItems(current => current.map(item =>
        item.folderKey && descendants.has(item.folderKey)
          ? { ...item, folderKey: parentKey } : item,
      ));
      setResultMessage('Carpeta eliminada. Los audios quedaron guardados en la carpeta superior.');
      // Its current navigation entry no longer exists. Return to the real
      // parent and let the ONE App history owner repair stale back entries.
      onFolderDeleted([...descendants], parentKey);
    } catch (failure) {
      setFolderActionError(failure instanceof Error ? failure.message : 'No se pudo borrar la carpeta.');
    } finally {
      folderActionBusyRef.current = false;
      setFolderActionBusy(false);
    }
  };

  const selectedRecords = items.filter(item => selectedAudioKeys.includes(item.key));

  const moveSelectedAudio = async (folderKey: string | null) => {
    if (movingAudioRef.current || !selectedRecords.length) return;
    movingAudioRef.current = true;
    setMovingAudio(true);
    setError('');
    const movedKeys: string[] = [];
    const failed: string[] = [];
    try {
      for (const item of selectedRecords) {
        if ((item.folderKey ?? null) === folderKey) {
          movedKeys.push(item.key);
          continue;
        }
        try {
          const confirmed = await moveAudioToFolder(item.key, folderKey);
          setItems(current => current.map(existing => existing.key === item.key ? confirmed : existing));
          movedKeys.push(item.key);
        } catch {
          failed.push(item.name);
        }
      }
      if (movedKeys.length && selectedAudio && movedKeys.includes(selectedAudio.key)) {
        audioRef.current?.pause();
        setSelectedAudio(null);
        setPlaying(false);
      }
      setSelectedAudioKeys(current => current.filter(key => !movedKeys.includes(key)));
      if (failed.length) setError(`No se pudieron mover ${failed.length} MP3. Conservan su ubicación anterior.`);
      if (movedKeys.length) setResultMessage(movedKeys.length === 1 ? 'Audio movido.' : `${movedKeys.length} Audio movidos.`);
    } finally {
      movingAudioRef.current = false;
      setMovingAudio(false);
      setMoveSelectionOpen(false);
    }
  };

  const deleteSelectedAudio = async () => {
    if (deletingSelected || !selectedRecords.length) return;
    setDeletingSelected(true);
    setError('');
    const done: string[] = [];
    try {
      for (let index = 0; index < selectedRecords.length; index += 30) {
        const batch = selectedRecords.slice(index, index + 30).map(item => item.key);
        const removed = await trashAudioFiles(batch);
        done.push(...removed);
        if (removed.length !== batch.length) {
          setError('Algunos audios no pudieron moverse a la Papelera. Se mantienen seleccionados.');
          break;
        }
      }
    } catch(failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo borrar el audio.');
    } finally {
      if (done.length) {
        const keys = new Set(done);
        setItems(current => current.filter(item => !keys.has(item.key)));
        setSelectedAudioKeys(current => current.filter(key => !keys.has(key)));
        if (selectedAudio && keys.has(selectedAudio.key)) {
          audioRef.current?.pause();
          setSelectedAudio(null);
          setPlaying(false);
          setPlaybackError('');
        }
        setResultMessage(done.length === 1
          ? 'Audio movido a la Papelera de AUDIO.'
          : `${done.length} Audio movidos a la Papelera de AUDIO.`);
      }
      setDeletingSelected(false);
      setConfirmDeletion(false);
    }
  };

  const openAudioTrash = async () => {
    if (trashOpen) return;
    setTrashOpen(true);
    setTrashLoading(true);
    setTrashError('');
    try {
      const audio = await listTrashedAudio();
      setTrashedItems(audio);
    } catch(failure) {
      setTrashError(failure instanceof Error ? failure.message : 'No se pudo cargar la Papelera.');
    } finally {
      setTrashLoading(false);
    }
  };

  const restoreTrashedAudio = async (key: string) => {
    if (trashBusy) return;
    setTrashBusy(true);
    setTrashError('');
    try {
      const confirmed = await restoreAudioFiles([key]);
      const saved = confirmed.find(item => item.key === key);
      if (!saved) throw new Error('No se confirmó la restauración.');
      setTrashedItems(current => current.filter(item => item.key !== key));
      // The server returns the real folder assignment (or AUDIO root if it was deleted).
      setItems(current => [saved, ...current.filter(item => item.key !== key)]
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)));
      setResultMessage('Audio restaurado en AUDIO.');
    } catch(failure) {
      setTrashError(failure instanceof Error ? failure.message : 'No se pudo restaurar el audio.');
    } finally {
      setTrashBusy(false);
    }
  };

  const requestUpload = () => {
    onToggleMenu();
    if (!nativeAudioPickerReady) {
      setError('Actualiza HAVANA CLOUD para subir audio desde la aplicación. Mientras tanto, puedes usar Chrome.');
      return;
    }
    setError('');
    if (window.HavanaNativeUploads?.supportsNativeAudioUpload?.() === true && window.HavanaNativeUploads.pickAudioFiles) {
      window.HavanaNativeUploads.pickAudioFiles(currentFolderKey ?? '', currentFolder?.name ?? 'AUDIO');
      return;
    }
    inputRef.current?.click();
  };

  return (
    <section className="hnAudioLibrary" aria-label="Biblioteca de audio">
      <header className={`hnAudioLibraryHeader ${selectedAudioKeys.length ? 'hnAudioLibrarySelectionActive' : ''}`}>
        {selectedAudioKeys.length ? (
          <div className="hnAudioSelectionHeader" role="toolbar" aria-label="Acciones de audios seleccionados">
            <button type="button" className="hnAudioSelectionClose" aria-label="Cancelar selección"
              onClick={() => setSelectedAudioKeys([])}>×</button>
            <strong className="hnAudioSelectionCount">{selectedAudioKeys.length}</strong>
            <div className="hnAudioSelectionActions">
              <button type="button" onClick={() => {
                downloadAudioFiles(selectedRecords, setResultMessage);
                setSelectedAudioKeys([]);
              }}>DESCARGAR</button>
              <button type="button" disabled={movingAudio || deletingSelected}
                onClick={() => setMoveSelectionOpen(true)}>MOVER</button>
              <button type="button" className="hnAudioSelectionDanger"
                disabled={movingAudio || deletingSelected}
                onClick={() => setConfirmDeletion(true)}>BORRAR</button>
            </div>
          </div>
        ) : (
          <>
            <button type="button" className="hnAudioLibraryBack"
              onClick={() => { audioRef.current?.pause(); onBack(); }}
              aria-label={currentFolderKey ? 'Volver a la carpeta anterior' : 'Volver a Álbumes'}>
              <span aria-hidden="true">‹</span><span>VOLVER</span>
            </button>
            {currentFolder ? (
              <button type="button" className="hnAudioLibraryFolderOptions"
                onClick={() => onFolderActions(currentFolder.key)}
                aria-label={'Opciones de carpeta ' + currentFolder.name}
                aria-haspopup="dialog">
                <span aria-hidden="true">⋮</span>
              </button>
            ) : (
              <button type="button" className="hnAudioTrashOpen" aria-label="Abrir Papelera de AUDIO"
                onClick={() => { void openAudioTrash(); }}>PAPELERA</button>
            )}
          </>
        )}
      </header>

      <div className="hnAudioLibraryContent">
        <p className="hnAudioLibraryEyebrow">{folderPath.length ? ['AUDIO', ...folderPath].join(' / ') : 'BIBLIOTECA PRIVADA'}</p>
        <h1>{currentFolder?.name ?? 'AUDIO'}</h1>
        {nativeAudioBanner}

        <AudioFoldersSection folders={folders} parentKey={currentFolderKey}
          targetFolderKey={audioDrag.targetFolderKey} galleryMedia={galleryMedia}
          onOpen={onOpenFolder} />

        {uploading && (
          <div className="hnAudioLibraryProgress" role="progressbar"
            aria-label="Subiendo audio" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
            <span style={{ width: `${progress}%` }} />
          </div>
        )}
        {movingAudio && <p className="hnAudioLibraryMoving" role="status">Moviendo audio…</p>}
        {resultMessage && <p role="status" className="hnAudioLibraryNotice">{resultMessage}</p>}
        {error && <p role="alert" className="hnAudioLibraryError">{error}</p>}
        {loading ? (
          <p className="hnAudioLibraryLoading" role="status">Cargando AUDIO…</p>
        ) : visibleItems.length ? (
          <div className="hnAudioLibraryRecords" aria-label="Archivos de audio">
            <ul>
              {visibleItems.map(item => (
                <li key={item.key} className={`hnAudioLibraryRecord ${audioDrag.visual?.key === item.key ? 'hnAudioDragSource' : ''} ${selectedAudioKeys.includes(item.key) ? 'hnAudioRecordSelected' : ''}`}>
                  <button className="hnAudioLibraryRecordButton" type="button"
                    onPointerDown={event => { if (!movingAudioRef.current) audioDrag.onPointerDown(item, event); }}
                    onPointerMove={audioDrag.onPointerMove}
                    onPointerUp={audioDrag.onPointerUp}
                    onPointerCancel={audioDrag.onPointerCancel}
                    onPointerLeave={audioDrag.onPointerLeave}
                    onContextMenu={event => {
                      event.preventDefault();
                      setSelectedAudioKeys(current => current.includes(item.key) ? current : [...current, item.key]);
                    }}
                    onClick={() => {
                      if (audioDrag.consumeSuppressedClick(item.key)) return;
                      if (selectedAudioKeys.length) {
                        setSelectedAudioKeys(current => current.includes(item.key)
                          ? current.filter(key => key !== item.key) : [...current, item.key]);
                      } else playItem(item);
                    }}
                    aria-label={selectedAudioKeys.length
                      ? `Seleccionar ${item.name}`
                      : `${selectedAudio?.key === item.key && playing ? 'Pausar' : 'Reproducir'} ${item.name}`}
                    aria-pressed={selectedAudioKeys.includes(item.key) ||
                      (!selectedAudioKeys.length && selectedAudio?.key === item.key && playing)}>
                    <span className="hnAudioLibraryRecordIcon" aria-hidden="true">
                      {selectedAudioKeys.includes(item.key) ? '✓' : '♫'}
                    </span>
                    <span className="hnAudioLibraryRecordDetails">
                      <strong>{item.name}</strong><small>{formatAudioBytes(item.size)}</small>
                    </span>
                    <span className="hnAudioLibraryRecordPlay" aria-hidden="true">
                      {selectedAudioKeys.includes(item.key) ? '✓' :
                        selectedAudio?.key === item.key && playing ? 'Ⅱ' : '▶'}
                    </span>
                  </button>
                  <button type="button" className="hnAudioRecordInfo"
                    aria-label={`Detalles de ${item.name}`}
                    onClick={() => setDetailsItem(item)}>ⓘ</button>
                </li>
              ))}
            </ul>
          </div>
        ) : !folders.some(folder => (folder.parentKey ?? null) === currentFolderKey) ? (
          <p className="hnAudioLibraryEmptyNote">Esta carpeta está vacía.</p>
        ) : null}

        <div className="hnAudioLibraryPlayer" hidden={!selectedAudio}>
          {selectedAudio && (
            <p className="hnAudioLibraryNowPlaying" aria-live="polite">
              {playing ? 'REPRODUCIENDO' : 'LISTO PARA REPRODUCIR'} · {selectedAudio.name}
            </p>
          )}
          <audio ref={audioRef} controls preload="none" aria-label="Reproductor de audio"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onError={event => {
              if (selectedAudio) {
                setPlaying(false);
                setPlaybackError(describeAudioPlaybackFailure(event.currentTarget.error?.code));
              }
            }} />
          {playbackError && <p className="hnAudioLibraryPlaybackError" role="alert">{playbackError}</p>}
        </div>
      </div>

      {audioDrag.visual && (
        <div ref={audioDrag.ghostRef} className="hnAudioDragGhost" aria-hidden="true"
          style={{ left: audioDrag.visual.left, top: audioDrag.visual.top, width: audioDrag.visual.width }}>
          <span className="hnAudioLibraryRecordIcon">♫</span>
          <span className="hnAudioDragGhostName">{audioDrag.visual.name}</span>
        </div>
      )}

      <input ref={inputRef} className="hnAudioLibraryFileInput" type="file"
        accept=".mp3,.m4a,audio/mpeg,audio/mp4,audio/x-m4a,audio/m4a,audio/aac" aria-label="Seleccionar archivo de audio"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void selectedAudioFile(file);
        }} />

      {menuOpen && <GalleryPlusMenu uploading={uploading} uploadLabel={nativeAudioPickerReady ? 'SUBIR AUDIO' : 'SUBIR AUDIO (ACTUALIZA APP)'}
        onClose={onToggleMenu} onCreateFolder={onCreateRequested} onUpload={requestUpload} />}
      <button type="button" className={`hnAudioFab dockAdd ${menuOpen ? 'open' : ''}`}
        aria-label="Crear carpeta o subir audio" aria-expanded={menuOpen}
        onClick={onToggleMenu}>+</button>

      {createOpen && <CreateFolderSheet name={folderName} creating={folderSaving}
        onChange={setFolderName} onSubmit={saveFolder}
        onClose={() => { if (!folderSaving) { setFolderName(''); onCloseCreate(); } }} />}

      {detailsItem && (
        <AudioDetailsSheet item={detailsItem} folders={folders}
          accountLabel={googleAccounts.find(account => account.id === detailsItem.accountId)?.displayName}
          onClose={() => setDetailsItem(null)} />
      )}

      {moveSelectionOpen && (
        <MoveMediaSheet folders={folders} selectedCount={selectedAudioKeys.length}
          currentFolderKey={currentFolderKey} movingMedia={movingAudio}
          title="Mover audio a carpeta" rootLabel="AUDIO · RAÍZ"
          folderDisplayPath={folder => {
            const parts = [folder.name];
            let parent = folders.find(entry => entry.key === folder.parentKey);
            const seen = new Set<string>([folder.key]);
            while (parent && !seen.has(parent.key)) {
              parts.unshift(parent.name);
              seen.add(parent.key);
              parent = folders.find(entry => entry.key === parent?.parentKey);
            }
            return ['AUDIO', ...parts].join(' / ');
          }}
          onMove={key => { void moveSelectedAudio(key); }}
          onClose={() => { if (!movingAudio) setMoveSelectionOpen(false); }} />
      )}

      {confirmDeletion && (
        <DeleteMediaSheet selectedCount={selectedAudioKeys.length}
          deletingMedia={deletingSelected}
          description="Dejarán de aparecer en AUDIO y pasarán a su Papelera. Puedes restaurarlos después."
          onClose={() => { if (!deletingSelected) setConfirmDeletion(false); }}
          onConfirm={() => { void deleteSelectedAudio(); }} />
      )}

      {trashOpen && (
        <AudioTrashSheet items={trashedItems} loading={trashLoading} busy={trashBusy}
          error={trashError} onClose={() => { if (!trashBusy) setTrashOpen(false); }}
          onRestore={key => { void restoreTrashedAudio(key); }} />
      )}

      {actionFolder && (
        <AudioFolderActions key={actionFolder.key} folder={actionFolder}
          folders={folders} galleryFolders={galleryFolders} galleryMedia={galleryMedia}
          busy={folderActionBusy} error={folderActionError}
          onSave={changes => { void saveAudioFolderAction(changes); }}
          onDelete={() => { void deleteAudioFolderAction(); }}
          onClearError={() => setFolderActionError('')}
          onClose={onCloseFolderActions} />
      )}
    </section>
  );
}
