import { useMemo, useState } from 'react';
import type { MediaRecord } from '../../services/media-types';
import type { AudioFolder } from './audio-folders';

function FolderCover({ coverKey, revision }: { coverKey?: string | null; revision?: string }) {
  const src = coverKey
    ? '/api/media/' + encodeURIComponent(coverKey) + '/thumbnail'
      + (revision ? '?v=' + encodeURIComponent(revision) : '')
    : '';
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || broken === src) return <span aria-hidden="true">▣</span>;
  return <img src={src} alt="" loading="lazy" decoding="async" draggable={false}
    onError={() => setBroken(src)} />;
}

/** AUDIO folder tiles keep the gallery-style three-dot action separate from open. */
export default function AudioFoldersSection({
  folders, parentKey, targetFolderKey, galleryMedia, onOpen, onActions,
}: {
  folders: AudioFolder[];
  parentKey: string | null;
  targetFolderKey: string | null;
  galleryMedia: MediaRecord[];
  onOpen: (key: string) => void;
  onActions: (key: string) => void;
}) {
  const visible = folders.filter(folder => (folder.parentKey ?? null) === parentKey);
  const photoByKey = useMemo(
    () => new Map(galleryMedia.map(item => [item.key, item])),
    [galleryMedia],
  );
  if (!visible.length) return null;
  return (
    <div className="hnAudioFolderGrid" aria-label="Carpetas">
      {visible.map(folder => {
        const photo = photoByKey.get(folder.coverMediaKey ?? '');
        return (
          <div key={folder.key} data-audio-folder-key={folder.key}
            className={'hnAudioFolderTile ' + (targetFolderKey === folder.key ? 'hnAudioFolderDropTarget' : '')}>
            <button type="button" className="hnAudioFolderOpen"
              onClick={() => onOpen(folder.key)}
              aria-label={'Abrir carpeta ' + folder.name}>
              <span className="hnAudioFolderGraphic" aria-hidden="true">
                <FolderCover coverKey={folder.coverMediaKey}
                  revision={photo?.driveModifiedAt || photo?.uploadedAt} />
              </span>
              <span className="hnAudioFolderName">{folder.name}</span>
            </button>
            <button type="button" className="hnAudioFolderOptions"
              onClick={() => onActions(folder.key)}
              aria-label={'Opciones de carpeta ' + folder.name}>⋮</button>
          </div>
        );
      })}
    </div>
  );
}
