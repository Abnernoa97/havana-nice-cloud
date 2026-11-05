import type { MediaRecord } from '../../services/media-types';

/** A PDF or other non-image document is not a photo. Do not request it as an
 * image in Trash or show a broken thumbnail when its remote bytes are valid.
 */
export function isTrashFileWithoutImagePreview(item: Pick<MediaRecord, 'name' | 'mimeType'>): boolean {
  return /\.pdf$/i.test(item.name.trim()) ||
    (!item.mimeType.startsWith('image/') && !item.mimeType.startsWith('video/'));
}

export default function TrashFilePlaceholder({item, viewer = false}: {
  item: Pick<MediaRecord, 'name' | 'mimeType'>;
  viewer?: boolean;
}) {
  const isPdf = item.mimeType.toLowerCase() === 'application/pdf' || /\.pdf$/i.test(item.name.trim());
  return (
    <div className={'trashFilePlaceholder' + (viewer ? ' viewer' : '')} role="img" aria-label={'Archivo ' + (isPdf ? 'PDF' : 'sin vista previa') + ': ' + item.name}>
      <strong aria-hidden="true">{isPdf ? 'PDF' : 'FILE'}</strong>
      {viewer && <small>Este tipo de archivo no tiene vista previa de imagen en Papelera.</small>}
    </div>
  );
}
