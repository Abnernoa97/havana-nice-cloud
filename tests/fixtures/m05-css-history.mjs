// Exact source reversal used ONLY to reproduce the frozen 1610 CSS baseline
// and older historical tests; never imported by the production app.
import assert from 'node:assert/strict';
const edits = [
  {
    "path": "src/styles/base/editorial-palette.css",
    "before": ".dockItem small,\n.publicFooter a,\n.privateLink {",
    "after": ".dockItem small,\n.privateLink {"
  },
  {
    "path": "src/styles/base/editorial-palette.css",
    "before": ".dockItem,\n.dockAdd {\n  color: var(--hn-text) !important;\n}",
    "after": ".dockItem {\n  color: var(--hn-text) !important;\n}"
  },
  {
    "path": "src/styles/duplicates/mobile-layout.css",
    "before": ".duplicateGroupTop,\n.duplicateCopies,\n.duplicateTrashCopies,\n.duplicateSafetyNote {",
    "after": ".duplicateGroupTop,\n.duplicateCopies,\n.duplicateSafetyNote {"
  },
  {
    "path": "src/styles/gallery/proportions.css",
    "before": ".galleryAlbumsRoot .samsungAlbumTile .albumMeta b,\n.galleryAlbumsRoot .contentCollection.view-medium .folderTile .albumMeta b,\n.galleryAlbumsRoot .contentCollection.view-small .folderTile .albumMeta b,\n.galleryAlbumsRoot .contentCollection.view-large .folderTile .albumMeta b {\n  display: block;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  color: #174f83 !important;\n  font-size: 14.5px !important;\n  font-weight: 500;\n  line-height: 1.18;\n  letter-spacing: -.02em;\n}",
    "after": ".galleryAlbumsRoot .samsungAlbumTile .albumMeta b,\n.galleryAlbumsRoot .contentCollection.view-medium .folderTile .albumMeta b,\n.galleryAlbumsRoot .contentCollection.view-small .folderTile .albumMeta b,\n.galleryAlbumsRoot .contentCollection.view-large .folderTile .albumMeta b {\n  display: block;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  font-size: 14.5px !important;\n  font-weight: 500;\n  line-height: 1.18;\n  letter-spacing: -.02em;\n}\n\n.galleryAlbumsRoot .contentCollection.view-medium .folderTile .albumMeta b,\n.galleryAlbumsRoot .contentCollection.view-small .folderTile .albumMeta b,\n.galleryAlbumsRoot .contentCollection.view-large .folderTile .albumMeta b {\n  color: #174f83 !important;\n}"
  },
  {
    "path": "src/styles/gallery/proportions.css",
    "before": ".galleryAlbumsRoot .samsungAlbumTile .albumMeta small,\n.galleryAlbumsRoot .contentCollection.view-medium .folderTile .albumMeta small,\n.galleryAlbumsRoot .contentCollection.view-small .folderTile .albumMeta small,\n.galleryAlbumsRoot .contentCollection.view-large .folderTile .albumMeta small {\n  margin-top: 3px;\n  color: #8a949f !important;\n  font-size: 11.5px !important;\n  line-height: 1.1;\n}",
    "after": ".galleryAlbumsRoot .samsungAlbumTile .albumMeta small,\n.galleryAlbumsRoot .contentCollection.view-medium .folderTile .albumMeta small,\n.galleryAlbumsRoot .contentCollection.view-small .folderTile .albumMeta small,\n.galleryAlbumsRoot .contentCollection.view-large .folderTile .albumMeta small {\n  margin-top: 3px;\n  font-size: 11.5px !important;\n  line-height: 1.1;\n}\n\n.galleryAlbumsRoot .contentCollection.view-medium .folderTile .albumMeta small,\n.galleryAlbumsRoot .contentCollection.view-small .folderTile .albumMeta small,\n.galleryAlbumsRoot .contentCollection.view-large .folderTile .albumMeta small {\n  color: #8a949f !important;\n}"
  },
  {
    "path": "src/styles/gallery/unified-library.css",
    "before": ".contentTile .mediaPreview,\n.folderPreview {\n  position: relative;\n  display: block;\n  width: 100%;\n  aspect-ratio: 1 / 1;\n  overflow: hidden;\n  border: 0;\n  background: #0e0e0e;\n}",
    "after": ".contentTile .mediaPreview,\n.folderPreview {\n  position: relative;\n  width: 100%;\n  aspect-ratio: 1 / 1;\n  overflow: hidden;\n}\n\n.contentTile .mediaPreview {\n  display: block;\n  border: 0;\n  background: #0e0e0e;\n}"
  },
  {
    "path": "src/styles/gallery/unified-library.css",
    "before": ".dockItem,\n.dockAdd {\n  border: 0;\n  background: transparent;\n  color: #d7d4ce;\n  cursor: pointer;\n}",
    "after": ".dockItem {\n  border: 0;\n  background: transparent;\n  color: #d7d4ce;\n  cursor: pointer;\n}\n\n.dockAdd {\n  cursor: pointer;\n}"
  },
  {
    "path": "src/styles/media/details.css",
    "before": "  .mediaDetailsSheet {\n    width: 100% !important;\n  }\n\n  .mediaDetailsList > div {",
    "after": "  .mediaDetailsList > div {"
  }
];
export function restoreM05Baseline(path, source) {
  for (const {path:file,before,after} of edits.slice().reverse()) {
    if (file !== path) continue;
    assert.equal(source.split(after).length,2,'Unique M05 historical anchor: '+path);
    source=source.replace(after,before);
  }
  return source;
}
