import { useEffect, useRef, useState } from 'react';
import { fetchAudioLibrary, formatAudioBytes, uploadMp3File, type AudioItem } from './mp3-upload';
import { audioPlaybackUrl, describeAudioPlaybackFailure } from './mp3-playback';
import AudioFoldersSection from './AudioFoldersSection';
/**
 * AUDIO-only library. The installed Android shell stays untouched:
 * first MP3 uploads use Chrome/PWA's standard file picker.
 */
export default function AudioLibraryScreen({ onBack }: { onBack: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [items, setItems] = useState<AudioItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [resultMessage, setResultMessage] = useState('');
  const [error, setError] = useState('');
  const [selectedAudio, setSelectedAudio] = useState<AudioItem | null>(null);
  const [playing, setPlaying] = useState(false);
  const [playbackError, setPlaybackError] = useState('');
  const nativeShell = Boolean(window.HavanaNativeUploads?.isAvailable?.());

  useEffect(() => {
    let active = true;
    fetchAudioLibrary()
      .then(list => { if (active) setItems(list); })
      .catch(() => { if (active) setError('No se pudo cargar la biblioteca de audio.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  // One shared HTML5 <audio> element: selecting another song stops the previous
  // source. Browser-native controls own play/pause and seeking, not React timers.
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
    // Directly inside a user click, so Android WebView allows media playback.
    void player.play().catch(() => {
      setPlaying(false);
      setPlaybackError('No se pudo iniciar la reproducción. Intenta pulsar Play nuevamente.');
    });
  };

  const selectedMp3 = async (file: File) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setUploading(true);
    setProgress(0);
    setResultMessage('');
    setError('');
    try {
      const saved = await uploadMp3File(file, setProgress);
      setItems(current => [saved, ...current.filter(item => item.key !== saved.key)]);
      setResultMessage('MP3 guardado en Google Drive.');
      try {
        const current = await fetchAudioLibrary();
        setItems(current);
      } catch {
        setResultMessage('MP3 guardado. La lista se actualizará al volver a entrar.');
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo subir el MP3.');
    } finally {
      busyRef.current = false;
      setUploading(false);
    }
  };

  return (
    <section className="hnAudioLibrary" aria-label="Biblioteca de audio">
      <header className="hnAudioLibraryHeader">
        <button
          type="button"
          className="hnAudioLibraryBack"
          onClick={() => { audioRef.current?.pause(); onBack(); }}
          aria-label="Volver a la galería"
        >
          <span aria-hidden="true">‹</span>
          <span>VOLVER</span>
        </button>
        <span className="hnAudioLibraryBrand">HAVANA CLOUD</span>
      </header>
      <div className="hnAudioLibraryContent">
        <p className="hnAudioLibraryEyebrow">BIBLIOTECA PRIVADA</p>
        <h1>AUDIO</h1>
        <div className="hnAudioLibraryActions">
          <button
            className="hnAudioLibraryUpload"
            type="button"
            disabled={nativeShell || uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? `SUBIENDO · ${progress}%` : '+ SUBIR MP3'}
          </button>
          <input
            ref={inputRef}
            className="hnAudioLibraryFileInput"
            type="file"
            accept=".mp3,audio/mpeg"
            aria-label="Seleccionar archivo MP3"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void selectedMp3(file);
            }}
          />
          <p className="hnAudioLibraryHint">
            {nativeShell
              ? 'Para subir MP3, abre HAVANA CLOUD en Chrome o su PWA. Aquí aparecerán los mismos audios.'
              : 'Selecciona un MP3 desde tus archivos. Se conserva el original, sin comprimirlo.'}
          </p>
        </div>
        <AudioFoldersSection />
        {uploading && (
          <div className="hnAudioLibraryProgress" role="progressbar"
            aria-label="Subiendo MP3" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
            <span style={{ width: `${progress}%` }} />
          </div>
        )}
        {resultMessage && <p role="status" className="hnAudioLibraryNotice">{resultMessage}</p>}
        {error && <p role="alert" className="hnAudioLibraryError">{error}</p>}
        {loading ? (
          <p className="hnAudioLibraryLoading" role="status">Cargando audios…</p>
        ) : items.length ? (
          <div className="hnAudioLibraryRecords" aria-label="Archivos MP3 guardados">
            <p className="hnAudioLibraryRecordCount">{items.length} archivo{items.length === 1 ? '' : 's'}</p>
            <ul>
              {items.map(item => (
                <li key={item.key} className="hnAudioLibraryRecord">
                  <button
                    className="hnAudioLibraryRecordButton"
                    type="button"
                    onClick={() => playItem(item)}
                    aria-label={`${selectedAudio?.key === item.key && playing ? 'Pausar' : 'Reproducir'} ${item.name}`}
                    aria-pressed={selectedAudio?.key === item.key}
                  >
                    <span className="hnAudioLibraryRecordIcon" aria-hidden="true">♫</span>
                    <span className="hnAudioLibraryRecordDetails">
                      <strong>{item.name}</strong>
                      <small>{formatAudioBytes(item.size)}</small>
                    </span>
                    <span className="hnAudioLibraryRecordPlay" aria-hidden="true">
                      {selectedAudio?.key === item.key && playing ? 'Ⅱ' : '▶'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="hnAudioLibraryEmpty">
            <span className="hnAudioLibrarySymbol" aria-hidden="true">♫</span>
            <h2>Tu espacio para audios</h2>
            <p>Aquí aparecerán tus archivos MP3 archivados en Google Drive. Por ahora, la subida se realiza desde Chrome o la PWA.</p>
          </div>
        )}
        <div className="hnAudioLibraryPlayer" hidden={!selectedAudio}>
          {selectedAudio && (
            <p className="hnAudioLibraryNowPlaying" aria-live="polite">
              {playing ? 'REPRODUCIENDO' : 'LISTO PARA REPRODUCIR'} · {selectedAudio.name}
            </p>
          )}
          <audio
            ref={audioRef}
            controls
            preload="none"
            aria-label="Reproductor de audio"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onError={(event) => {
              if (selectedAudio) {
                setPlaying(false);
                setPlaybackError(describeAudioPlaybackFailure(event.currentTarget.error?.code));
              }
            }}
          />
          {playbackError && <p className="hnAudioLibraryPlaybackError" role="alert">{playbackError}</p>}
        </div>
      </div>
    </section>
  );
}
