import type { AudioFolder } from './audio-folders';

/** The same open-folder interaction used by Álbumes, scoped to AUDIO records. */
export default function AudioFoldersSection({
  folders, parentKey, targetFolderKey, onOpen,
}: {
  folders: AudioFolder[];
  parentKey: string | null;
  targetFolderKey: string | null;
  onOpen: (key: string) => void;
}) {
  const visible = folders.filter(folder => (folder.parentKey ?? null) === parentKey);
  if (!visible.length) return null;
  return (
    <div className="hnAudioFolderGrid" aria-label="Carpetas">
      {visible.map(folder => (
        <button key={folder.key} type="button" data-audio-folder-key={folder.key}
          className={`hnAudioFolderTile ${targetFolderKey === folder.key ? 'hnAudioFolderDropTarget' : ''}`}
          onClick={() => onOpen(folder.key)}
          aria-label={`Abrir carpeta ${folder.name}`}>
          <span className="hnAudioFolderGraphic" aria-hidden="true">▣</span>
          <span className="hnAudioFolderName">{folder.name}</span>
        </button>
      ))}
    </div>
  );
}
