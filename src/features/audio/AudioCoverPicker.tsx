import { useMemo, useState } from 'react';
import type { FolderRecord } from '../../services/folder-types';
import type { MediaRecord } from '../../services/media-types';

/**
 * Browse the already-loaded Fotos y Videos catalog, read-only.
 * Picking a cover writes only the photo key to AUDIO folder metadata.
 * No second gallery fetch, upload, copied image or new cache.
 */
export default function AudioCoverPicker({
  folders, media, busy, selectedKey, onChoose, onBack,
}: {
  folders: FolderRecord[];
  media: MediaRecord[];
  busy: boolean;
  selectedKey: string | null;
  onChoose: (key: string | null) => void;
  onBack: () => void;
}) {
  const [parentKey, setParentKey] = useState<string | null>(null);
  const [limit, setLimit] = useState(72);
  const visibleFolders = useMemo(
    () => folders.filter(folder => (folder.parentKey ?? null) === parentKey),
    [folders, parentKey],
  );
  const visiblePhotos = useMemo(
    () => media.filter(item => (item.folderKey ?? null) === parentKey
      && item.mimeType.startsWith('image/') && !item.trashedAt && !item.driveTrashed)
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)),
    [media, parentKey],
  );
  const here = folders.find(folder => folder.key === parentKey);
  const openFolder = (key: string) => {
    setParentKey(key);
    setLimit(72);
  };
  const goUp = () => {
    if (!parentKey) return onBack();
    setParentKey(here?.parentKey ?? null);
    setLimit(72);
  };

  return (
    <div className="hnAudioCoverPicker">
      <div className="hnAudioCoverPickerHeading">
        <button type="button" disabled={busy} onClick={goUp} aria-label="Volver">‹</button>
        <div><strong>Elegir portada</strong><small>{here?.name ?? 'Fotos y Videos'}</small></div>
      </div>
      <p>Selecciona una foto que ya tengas guardada. No se sube ni se duplica.</p>
      {selectedKey && !parentKey && (
        <button type="button" className="hnAudioCoverClear" disabled={busy}
          onClick={() => onChoose(null)}>QUITAR PORTADA</button>
      )}
      <div className="hnAudioCoverLibrary" aria-label="Fotos existentes">
        {visibleFolders.length > 0 && (
          <div className="hnAudioCoverFolders">
            {visibleFolders.map(folder => (
              <button type="button" key={folder.key} disabled={busy}
                onClick={() => openFolder(folder.key)} aria-label={'Abrir álbum ' + folder.name}>
                <span aria-hidden="true">▣</span>
                <small>{folder.name}</small>
              </button>
            ))}
          </div>
        )}
        {visiblePhotos.length > 0 && (
          <div className="hnAudioCoverPhotos">
            {visiblePhotos.slice(0, limit).map(item => (
              <button type="button" key={item.key} disabled={busy}
                className={selectedKey === item.key ? 'selected' : ''}
                onClick={() => onChoose(item.key)}
                aria-label={'Usar ' + item.name + ' como portada'}
                aria-pressed={selectedKey === item.key}>
                <img alt="" loading="lazy" decoding="async" draggable={false}
                  src={'/api/media/' + encodeURIComponent(item.key) + '/thumbnail?v=' +
                    encodeURIComponent(item.driveModifiedAt || item.uploadedAt || '1')} />
                {selectedKey === item.key && <span className="hnAudioCoverSelected" aria-hidden="true">✓</span>}
              </button>
            ))}
          </div>
        )}
        {visiblePhotos.length > limit && (
          <button className="hnAudioCoverMore" type="button" disabled={busy}
            onClick={() => setLimit(value => value + 72)}>VER MÁS FOTOS</button>
        )}
        {!visibleFolders.length && !visiblePhotos.length && (
          <p className="hnAudioCoverEmpty">No hay fotos en esta ubicación.</p>
        )}
      </div>
    </div>
  );
}
