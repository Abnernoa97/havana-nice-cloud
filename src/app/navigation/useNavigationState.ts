import { useRef, useState } from 'react';
import type { FolderRecord } from '../../services/folder-types';
import type { MediaRecord } from '../../services/media-types';

export function useGallerySearchState() {
// region useGallerySearchState
  const [showGallerySearch, setShowGallerySearch] = useState(false);
  const [showGalleryMenu, setShowGalleryMenu] = useState(false);
  const [gallerySearch, setGallerySearch] = useState('');
// endregion useGallerySearchState
  return [
    showGallerySearch, setShowGallerySearch, showGalleryMenu, setShowGalleryMenu, gallerySearch,
    setGallerySearch,
  ] as const;
}

export type UseGallerySearchStateValues = {
  showGallerySearch: ReturnType<typeof useGallerySearchState>[0];
  setShowGallerySearch: ReturnType<typeof useGallerySearchState>[1];
  showGalleryMenu: ReturnType<typeof useGallerySearchState>[2];
  setShowGalleryMenu: ReturnType<typeof useGallerySearchState>[3];
  gallerySearch: ReturnType<typeof useGallerySearchState>[4];
  setGallerySearch: ReturnType<typeof useGallerySearchState>[5];
};

export function useMediaSelectionState() {
// region useMediaSelectionState
  const [actionMedia, setActionMedia] = useState<MediaRecord | null>(null);
  const [selectedMediaKeys, setSelectedMediaKeys] = useState<string[]>([]);
  const [showMoveMedia, setShowMoveMedia] = useState(false);
  const [movingMedia, setMovingMedia] = useState(false);
// endregion useMediaSelectionState
  return [
    actionMedia, setActionMedia, selectedMediaKeys, setSelectedMediaKeys, showMoveMedia,
    setShowMoveMedia, movingMedia, setMovingMedia,
  ] as const;
}

export type UseMediaSelectionStateValues = {
  actionMedia: ReturnType<typeof useMediaSelectionState>[0];
  setActionMedia: ReturnType<typeof useMediaSelectionState>[1];
  selectedMediaKeys: ReturnType<typeof useMediaSelectionState>[2];
  setSelectedMediaKeys: ReturnType<typeof useMediaSelectionState>[3];
  showMoveMedia: ReturnType<typeof useMediaSelectionState>[4];
  setShowMoveMedia: ReturnType<typeof useMediaSelectionState>[5];
  movingMedia: ReturnType<typeof useMediaSelectionState>[6];
  setMovingMedia: ReturnType<typeof useMediaSelectionState>[7];
};

export function useGalleryActionState() {
// region useGalleryActionState
  const [deleteMediaKeys, setDeleteMediaKeys] = useState<string[] | null>(null);
  const [deletingMedia, setDeletingMedia] = useState(false);
  const [folderAction, setFolderAction] = useState<FolderRecord | null>(null);
  const [folderActionMode, setFolderActionMode] = useState<'details' | 'rename' | 'move' | 'delete'>('details');
  const [folderRename, setFolderRename] = useState('');
// endregion useGalleryActionState
  return [
    deleteMediaKeys, setDeleteMediaKeys, deletingMedia, setDeletingMedia, folderAction,
    setFolderAction, folderActionMode, setFolderActionMode, folderRename, setFolderRename,
  ] as const;
}

export type UseGalleryActionStateValues = {
  deleteMediaKeys: ReturnType<typeof useGalleryActionState>[0];
  setDeleteMediaKeys: ReturnType<typeof useGalleryActionState>[1];
  deletingMedia: ReturnType<typeof useGalleryActionState>[2];
  setDeletingMedia: ReturnType<typeof useGalleryActionState>[3];
  folderAction: ReturnType<typeof useGalleryActionState>[4];
  setFolderAction: ReturnType<typeof useGalleryActionState>[5];
  folderActionMode: ReturnType<typeof useGalleryActionState>[6];
  setFolderActionMode: ReturnType<typeof useGalleryActionState>[7];
  folderRename: ReturnType<typeof useGalleryActionState>[8];
  setFolderRename: ReturnType<typeof useGalleryActionState>[9];
};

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
  return [
    currentFolderKey, setCurrentFolderKey, showPlusMenu, setShowPlusMenu, showAudioLibrary,
    setShowAudioLibrary, showBooks, setShowBooks, bookRoute, setBookRoute,
    bookId, setBookId, audioFolderKey, setAudioFolderKey, audioMenuOpen,
    setAudioMenuOpen, audioCreateOpen, setAudioCreateOpen, audioFolderActionKey, setAudioFolderActionKey,
    deletedAudioFolderFallbacksRef, showCreateFolder, setShowCreateFolder,
  ] as const;
}

export type UseLibraryNavigationStateValues = {
  currentFolderKey: ReturnType<typeof useLibraryNavigationState>[0];
  setCurrentFolderKey: ReturnType<typeof useLibraryNavigationState>[1];
  showPlusMenu: ReturnType<typeof useLibraryNavigationState>[2];
  setShowPlusMenu: ReturnType<typeof useLibraryNavigationState>[3];
  showAudioLibrary: ReturnType<typeof useLibraryNavigationState>[4];
  setShowAudioLibrary: ReturnType<typeof useLibraryNavigationState>[5];
  showBooks: ReturnType<typeof useLibraryNavigationState>[6];
  setShowBooks: ReturnType<typeof useLibraryNavigationState>[7];
  bookRoute: ReturnType<typeof useLibraryNavigationState>[8];
  setBookRoute: ReturnType<typeof useLibraryNavigationState>[9];
  bookId: ReturnType<typeof useLibraryNavigationState>[10];
  setBookId: ReturnType<typeof useLibraryNavigationState>[11];
  audioFolderKey: ReturnType<typeof useLibraryNavigationState>[12];
  setAudioFolderKey: ReturnType<typeof useLibraryNavigationState>[13];
  audioMenuOpen: ReturnType<typeof useLibraryNavigationState>[14];
  setAudioMenuOpen: ReturnType<typeof useLibraryNavigationState>[15];
  audioCreateOpen: ReturnType<typeof useLibraryNavigationState>[16];
  setAudioCreateOpen: ReturnType<typeof useLibraryNavigationState>[17];
  audioFolderActionKey: ReturnType<typeof useLibraryNavigationState>[18];
  setAudioFolderActionKey: ReturnType<typeof useLibraryNavigationState>[19];
  deletedAudioFolderFallbacksRef: ReturnType<typeof useLibraryNavigationState>[20];
  showCreateFolder: ReturnType<typeof useLibraryNavigationState>[21];
  setShowCreateFolder: ReturnType<typeof useLibraryNavigationState>[22];
};

export function useNavigationHistoryState() {
// region useNavigationHistoryState
  const navigationHistoryReadyRef = useRef(false);
// endregion useNavigationHistoryState
  return [
    navigationHistoryReadyRef,
  ] as const;
}

export type UseNavigationHistoryStateValues = {
  navigationHistoryReadyRef: ReturnType<typeof useNavigationHistoryState>[0];
};
