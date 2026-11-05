import { useRef, useState } from 'react';
import type { MediaRecord } from '../../services/media-types';

/** One owner for Trash panel and selection state; never fetches, removes,
 * restores or writes media itself. App retains the sole mutation queue.
 */
export default function useTrashState() {
  const [showTrash, setShowTrash] = useState(false);
  const [trashItems, setTrashItems] = useState<MediaRecord[]>([]);
  const [trashBusy, setTrashBusy] = useState(false);
  const [trashViewerKey, setTrashViewerKey] = useState<string | null>(null);
  const [trashSelectedKeys, setTrashSelectedKeys] = useState<string[]>([]);
  const [showTrashViewMenu, setShowTrashViewMenu] = useState(false);
  const [trashDeleteKeys, setTrashDeleteKeys] = useState<string[] | null>(null);
  const [trashFailure, setTrashFailure] = useState<string | null>(null);
  const trashReadVersionRef = useRef(0);
  return {
    showTrash, setShowTrash,
    trashItems, setTrashItems,
    trashBusy, setTrashBusy,
    trashViewerKey, setTrashViewerKey,
    trashSelectedKeys, setTrashSelectedKeys,
    showTrashViewMenu, setShowTrashViewMenu,
    trashDeleteKeys, setTrashDeleteKeys,
    trashFailure, setTrashFailure,
    trashReadVersionRef,
  };
}
