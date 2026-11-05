import type { ComponentProps } from 'react';
import type { MediaRecord } from '../../services/media-types';
import { formatReclaimableSpace } from '../../services/media-utilities';
import TrashGalleryHeader from './TrashGalleryHeader';
import TrashMediaList from './TrashMediaList';

interface TrashGalleryScreenProps {
  items: MediaRecord[];
  selectedKeys: string[];
  bytes: number;
  failure: string | null;
  Thumbnail: ComponentProps<typeof TrashMediaList>['Thumbnail'];
  header: ComponentProps<typeof TrashGalleryHeader>;
  list: Omit<ComponentProps<typeof TrashMediaList>, 'trashItems' | 'trashSelectedKeys' | 'Thumbnail'>;
}

/** One Trash display owner. App remains responsible for confirmation,
 * permission checks, optimistic updates and all remote/local deletions.
 */
export default function TrashGalleryScreen({items,selectedKeys,bytes,failure,Thumbnail,header,list}: TrashGalleryScreenProps) {
  return (
              <section className="galaxyTrashScreen trashGalleryScreen" aria-label="Papelera">
                <TrashGalleryHeader {...header} />

                <div className="galaxyTrashInfo trashGalleryInfo">
                  <b>{formatReclaimableSpace(bytes)} en Papelera</b>
                  <span>
                    {items.length} archivo{items.length === 1 ? '' : 's'} · el espacio se libera al borrar definitivamente.
                  </span>
                </div>
                {failure && <p className="trashFailureDetail" role="alert">{failure}</p>}

                {items.length ? (
                  <TrashMediaList
                    Thumbnail={Thumbnail}
                    trashItems={items}
                    trashSelectedKeys={selectedKeys}
                    {...list}
                  />
                ) : (
                  <div className="emptyCloud unifiedEmpty trashEmptyGallery">
                    <h2>La Papelera está vacía</h2>
                    <p>Los archivos que borres desde la galería aparecerán aquí.</p>
                  </div>
                )}
              </section>
  );
}
