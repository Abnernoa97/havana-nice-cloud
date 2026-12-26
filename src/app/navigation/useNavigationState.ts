import { useRef, useState } from 'react';
import type { FolderRecord } from '../../services/folder-types';
import type { MediaRecord } from '../../services/media-types';

export function useGallerySearchState() {
// region useGallerySearchState
  const [showGallerySearch, setShowGallerySearch] = useState(false);
  const [showGalleryMenu, setShowGalleryMenu] = useState(false);
  const [gallerySearch, setGallerySearch] = useState('');
// endregion useGallerySearchState
  return {
    showGallerySearch, setShowGallerySearch, showGalleryMenu, setShowGalleryMenu, gallerySearch,
    setGallerySearch,
  };
}

export function useMediaSelectionState() {
// region useMediaSelectionState
  const [actionMedia, setActionMedia] = useState<MediaRecord | null>(null);
  const [selectedMediaKeys, setSelectedMediaKeys] = useState<string[]>([]);
  const [showMoveMedia, setShowMoveMedia] = useState(false);
  const [movingMedia, setMovingMedia] = useState(false);
// endregion useMediaSelectionState
  return {
    actionMedia, setActionMedia, selectedMediaKeys, setSelectedMediaKeys, showMoveMedia,
    setShowMoveMedia, movingMedia, setMovingMedia,
  };
}

export function useGalleryActionState() {
// region useGalleryActionState
  const [deleteMediaKeys, setDeleteMediaKeys] = useState<string[] | null>(null);
  const [deletingMedia, setDeletingMedia] = useState(false);
  const [folderAction, setFolderAction] = useState<FolderRecord | null>(null);
  const [folderActionMode, setFolderActionMode] = useState<'details' | 'rename' | 'move' | 'delete'>('details');
  const [folderRename, setFolderRename] = useState('');
// endregion useGalleryActionState
  return {
    deleteMediaKeys, setDeleteMediaKeys, deletingMedia, setDeletingMedia, folderAction,
    setFolderAction, folderActionMode, setFolderActionMode, folderRename, setFolderRename,
  };
}

export function useLibraryNavigationState() {
// region useLibraryNavigationState
  const [currentFolderKey, setCurrentFolderKey] = useState<string | null>(null);
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [showAudioLibrary, setShowAudioLibrary] = useState(false);
  const [showBooks, setShowBooks] = useState(false);
  const [bookRoute, setBookRoute] = useState<'library' | 'editor' | 'reader'>('library');
  const [bookId, setBookId] = useState<string | null>(null);
  const [audioFolderKey, setAudioFolderKey] = useState<string | null>(null);
  const [audioMenuOpen, setAudioMenuOpen] = useState(false);
  const [audioCreateOpen, setAudioCreateOpen] = useState(false);
  const [audioFolderActionKey, setAudioFolderActionKey] = useState<string | null>(null);
  // Deleting a virtual AUDIO folder must never reopen it via Android/PWA Back.
  const deletedAudioFolderFallbacksRef = useRef<Map<string, string | null>>(new Map());
  const [showCreateFolder, setShowCreateFolder] = useState(false);
// endregion useLibraryNavigationState
  return {
    currentFolderKey, setCurrentFolderKey, showPlusMenu, setShowPlusMenu, showAudioLibrary,
    setShowAudioLibrary, showBooks, setShowBooks, bookRoute, setBookRoute,
    bookId, setBookId, audioFolderKey, setAudioFolderKey, audioMenuOpen,
    setAudioMenuOpen, audioCreateOpen, setAudioCreateOpen, audioFolderActionKey, setAudioFolderActionKey,
    deletedAudioFolderFallbacksRef, showCreateFolder, setShowCreateFolder,
  };
}

export function useNavigationHistoryState() {
// region useNavigationHistoryState
  const navigationHistoryReadyRef = useRef(false);
// endregion useNavigationHistoryState
  return {
    navigationHistoryReadyRef,
  };
}
