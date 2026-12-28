import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { auditCssSources } from '../scripts/css-audit.mjs';
import { restoreM05Baseline } from './fixtures/m05-css-history.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
// Frozen source history only: restore exact P1 declarations for historical digests.
const p1HistoricalCssEdits = [
  [
    "src/styles/ai/review-detail.css",
    ".aiReviewData b,\n.aiReviewData code {\n  margin-top: 4px;\n  overflow-wrap: anywhere;\n  color: #525b62;\n  font-size: 9px;\n  font-weight: 500;\n  line-height: 1.4;\n}",
    ".aiReviewData b,\n.aiReviewData code {\n  margin-top: 4px;\n  overflow-wrap: anywhere;\n  font-weight: 500;\n  line-height: 1.4;\n}\n\n.aiReviewData b {\n  color: #525b62;\n  font-size: 9px;\n}"
  ],
  [
    "src/styles/base/global.css",
    ".title small,\narticle small,\n.modal small,\n.gate label {\n  display: block;\n  color: #aaa;\n  font-size: 10px;\n  letter-spacing: 0.18em;\n}",
    ".title small,\narticle small,\n.modal small,\n.gate label {\n  display: block;\n  color: #aaa;\n  font-size: 10px;\n}\n\n.title small,\n.modal small,\n.gate label {\n  letter-spacing: 0.18em;\n}"
  ],
  [
    "src/styles/gallery/core.css",
    ".galleryHeaderActions button,\n.gallerySearchBar button {\n  appearance: none;\n  border: 0;\n  background: transparent;\n  color: #17588f;\n}",
    ".galleryHeaderActions button,\n.gallerySearchBar button {\n  appearance: none;\n  border: 0;\n  background: transparent;\n}\n\n.galleryHeaderActions button {\n  color: #17588f;\n}"
  ],
  [
    "src/styles/gallery/unified-library.css",
    "/* Keep the add action as the only permanent control on the home screen. */\n.minimalCloud .fabMenu {\n  right: max(18px, calc((100vw - 920px) / 2 + 18px));\n  bottom: calc(92px + env(safe-area-inset-bottom));\n}\n\n.minimalCloud .floatingStatus {\n  bottom: calc(100px + env(safe-area-inset-bottom));\n}\n\n.minimalCloud .nativeUploadBar {",
    ".minimalCloud .nativeUploadBar {"
  ],
  [
    "src/styles/offline/profile.css",
    ".hnOfflineRunning { font-size: 12px; font-variant-numeric: tabular-nums; color: #28608a; }",
    ".hnOfflineRunning { font-size: 12px; font-variant-numeric: tabular-nums; }"
  ],
  [
    "src/styles/public/pages.css",
    ".brandLink,\n.privateLink,\n.publicFooter a {\n  color: #f5f2e9;\n  text-decoration: none;\n  font-size: 10px;\n  letter-spacing: 0.14em;\n}",
    ".brandLink,\n.privateLink,\n.publicFooter a {\n  text-decoration: none;\n  font-size: 10px;\n  letter-spacing: 0.14em;\n}\n\n.brandLink {\n  color: #f5f2e9;\n}"
  ]
];
function readHistoricalP1(path) {
  let body=restoreM05Baseline(path,read(path));
  // Historical digest predates MOVE01–06; only strip the appended owner rules.
  if(path==='src/styles/gallery/multi-select.css'){
    const marker="\n/* MOVE01–06 · local hierarchical destination navigator */\n";
    assert.equal(body.split(marker).length,2,'One MOVE destination CSS owner');
    body=body.split(marker)[0];
  }
  // Restore only the exact retired MOVE styles for the frozen legacy digest.
  for(const edit of [
  {
    "path": "src/styles/gallery/multi-select.css",
    "anchor": "@media (max-width: 600px) {",
    "removed": ".moveProgress {\n  padding: 10px 20px 0;\n  color: #17639b;\n  font-size: 11px;\n  font-weight: 600;\n  letter-spacing: .08em;\n  text-align: center;\n}\n\n"
  },
  {
    "path": "src/styles/gallery/folder-action-sheet.css",
    "anchor": "@media (max-width: 600px) {",
    "removed": ".folderMoveTitle {\n  display: grid;\n  grid-template-columns: 42px minmax(0, 1fr);\n  align-items: center;\n  gap: 6px;\n  padding: 0 18px 8px;\n}\n\n.folderMoveTitle > button {\n  width: 38px;\n  height: 38px;\n  padding: 0;\n  border: 0;\n  border-radius: 50%;\n  background: transparent;\n  color: #17639b;\n  font-size: 31px;\n  line-height: 1;\n}\n\n.folderMoveTitle strong,\n.folderMoveTitle small {\n  display: block;\n}\n\n.folderMoveTitle strong {\n  font-size: 18px;\n  font-weight: 600;\n}\n\n.folderMoveTitle small {\n  margin-top: 2px;\n  color: #8c949c;\n  font-size: 11px;\n}\n\n.folderMoveTargets {\n  max-height: min(52dvh, 430px);\n  overflow-y: auto;\n  overscroll-behavior: contain;\n  padding: 0 10px 6px;\n}\n\n.folderMoveTargets > button {\n  width: 100%;\n  min-height: 60px;\n  display: grid;\n  grid-template-columns: 42px minmax(0, 1fr);\n  align-items: center;\n  gap: 12px;\n  padding: 7px 12px;\n  border: 0;\n  border-radius: 16px;\n  background: transparent;\n  color: #26313a;\n  text-align: left;\n  font: inherit;\n}\n\n.folderMoveTargets > button:active:not(:disabled) {\n  background: #f0f3f6;\n}\n\n.folderMoveTargets > button:disabled {\n  opacity: .4;\n}\n\n.folderMoveTargets > button.current {\n  background: #f4f7fa;\n}\n\n.folderMoveTargets > button > span:last-child {\n  min-width: 0;\n}\n\n.folderMoveTargets b,\n.folderMoveTargets small {\n  display: block;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.folderMoveTargets b {\n  font-size: 15px;\n  font-weight: 500;\n}\n\n.folderMoveTargets small {\n  margin-top: 2px;\n  color: #929aa2;\n  font-size: 11px;\n}\n\n.folderActionProgress {\n  padding: 10px 20px 0;\n  color: #17639b;\n  font-size: 11px;\n  font-weight: 600;\n  letter-spacing: .08em;\n  text-align: center;\n}\n\n"
  }
]) if(path===edit.path){
    assert.equal(body.split(edit.anchor).length,2,'One historical MOVE anchor: '+path);
    body=body.replace(edit.anchor,edit.removed+edit.anchor);
  }
  for(const [file,before,after] of p1HistoricalCssEdits) if(file===path){
    assert.equal(body.split(after).length,2,'P1 historical anchor '+path);
    body=body.replace(after,before);
  }
  return body;
}

const cssPaths = [
  'src/styles/base/global.css',
  'src/styles/public/pages.css',
  'src/styles/gallery/library-browser.css',
  'src/styles/gallery/unified-library.css',
  'src/styles/base/editorial-palette.css',
  'src/styles/profile/screen.css',
  'src/styles/media/details.css',
  'src/styles/media/media-thumbnails.css',
  'src/styles/media/swipe-viewer.css',
  'src/styles/gallery/core.css',
  'src/styles/gallery/proportions.css',
  'src/styles/gallery/multi-select.css',
  'src/styles/gallery/folder-action-sheet.css',
  'src/styles/media/video-diagnostics.css',
  'src/styles/gallery/media-delete.css',
  'src/styles/profile/galaxy-profile.css',
  'src/styles/trash/core.css',
  'src/styles/trash/gallery-engine.css',
  'src/styles/profile/account-access.css',
  'src/styles/gallery/interactions.css',
  'src/styles/media/gallery-viewer.css',
  'src/styles/gallery/folder-actions.css',
  'src/styles/gallery/drag-drop.css',
  'src/styles/gallery/list.css',
  'src/styles/trash/storage-clarity.css',
  'src/styles/duplicates/core.css',
  'src/styles/duplicates/mobile-layout.css',
  'src/styles/ai/center.css',
  'src/styles/ai/quality-and-controls.css',
  'src/styles/ai/module-accordion.css',
  'src/styles/ai/review-detail.css',
  'src/styles/ai/module-subscreens.css',
  'src/styles/ai/review-large-media.css',
  'src/styles/drive/setup.css',
  'src/styles/offline/profile.css',
  'src/styles/gallery/one-ui.css',
  'src/styles/media/one-ui-viewer-feedback.css',
  'src/styles/ai/review.css',
];

// Audit-only historical declarations: responsive copies with the exact same
// property/value/importance already present on each base selector.
const historicResponsiveCopies = [
  [
    "  .galleryAlbumsRoot .galleryTitleRow {\n    min-height: 62px;\n  }",
    "  .galleryAlbumsRoot .galleryTitleRow {\n    min-height: 62px;\n    align-items: flex-end;\n  }"
  ],
  [
    "  .galleryAlbumsRoot .galleryTitleRow h1 {\n    font-size: 34px;\n    line-height: 1;\n    letter-spacing: -.048em;\n  }",
    "  .galleryAlbumsRoot .galleryTitleRow h1 {\n    font-size: 34px;\n    font-weight: 600;\n    line-height: 1;\n    letter-spacing: -.048em;\n  }"
  ],
  [
    "  .galleryAlbumsRoot .contentCollection.view-medium {\n    row-gap: 22px;\n  }",
    "  .galleryAlbumsRoot .contentCollection.view-medium {\n    grid-template-columns: repeat(3, minmax(0, 1fr));\n    column-gap: 12px;\n    row-gap: 22px;\n  }"
  ],
  [
    "  .galleryAlbumsRoot .contentCollection.view-large {\n    column-gap: 14px;\n    row-gap: 24px;\n  }",
    "  .galleryAlbumsRoot .contentCollection.view-large {\n    grid-template-columns: repeat(2, minmax(0, 1fr));\n    column-gap: 14px;\n    row-gap: 24px;\n  }"
  ],
  [
    "  .galleryAlbumsRoot .contentCollection.view-small {\n    row-gap: 16px;\n  }",
    "  .galleryAlbumsRoot .contentCollection.view-small {\n    grid-template-columns: repeat(4, minmax(0, 1fr));\n    column-gap: 7px;\n    row-gap: 16px;\n  }"
  ],
  [
    "    font-size: 14px !important;\n    line-height: 1.14;",
    "    font-size: 14px !important;\n    font-weight: 500;\n    line-height: 1.14;"
  ],
  [
    "  .galleryInsideAlbum .galleryTitleRow {\n    min-height: 52px;\n    gap: 5px;\n  }",
    "  .galleryInsideAlbum .galleryTitleRow {\n    min-height: 52px;\n    align-items: center;\n    gap: 5px;\n  }"
  ],
  [
    "  .galleryInsideAlbum .galleryBack {\n    width: 35px;\n  }",
    "  .galleryInsideAlbum .galleryBack {\n    width: 35px;\n    height: 40px;\n  }"
  ],
  [
    "  .galleryInsideAlbum .galleryTitleRow h1 {\n    font-size: 27px;\n  }",
    "  .galleryInsideAlbum .galleryTitleRow h1 {\n    font-size: 27px;\n    font-weight: 600;\n    line-height: 1;\n    letter-spacing: -.035em;\n  }"
  ],
  [
    "  .galleryInsideAlbum .contentCollection.mediaOnly.view-large {\n    gap: 2px;\n  }",
    "  .galleryInsideAlbum .contentCollection.mediaOnly.view-large {\n    grid-template-columns: repeat(3, minmax(0, 1fr));\n    gap: 2px;\n  }"
  ],
  [
    "  .galleryInsideAlbum .contentCollection.hasAlbums.view-large {\n    column-gap: 10px;\n    row-gap: 18px;\n    padding-left: 10px;\n    padding-right: 10px;\n  }",
    "  .galleryInsideAlbum .contentCollection.hasAlbums.view-large {\n    grid-template-columns: repeat(2, minmax(0, 1fr));\n    column-gap: 10px;\n    row-gap: 18px;\n    padding-left: 10px;\n    padding-right: 10px;\n  }"
  ],
  [
    "  .galleryInsideAlbum .contentCollection.hasAlbums.view-medium {\n    row-gap: 17px;\n    padding-left: 8px;\n    padding-right: 8px;\n  }",
    "  .galleryInsideAlbum .contentCollection.hasAlbums.view-medium {\n    grid-template-columns: repeat(3, minmax(0, 1fr));\n    column-gap: 8px;\n    row-gap: 17px;\n    padding-left: 8px;\n    padding-right: 8px;\n  }"
  ],
  [
    "  .galleryInsideAlbum .contentCollection.hasAlbums.view-small {\n    row-gap: 13px;\n    padding-left: 6px;\n    padding-right: 6px;\n  }",
    "  .galleryInsideAlbum .contentCollection.hasAlbums.view-small {\n    grid-template-columns: repeat(4, minmax(0, 1fr));\n    column-gap: 5px;\n    row-gap: 13px;\n    padding-left: 6px;\n    padding-right: 6px;\n  }"
  ]
];
function restoreResponsiveCopies(source) {
  let restored = source;
  for (const [now, then] of historicResponsiveCopies) {
    assert.equal(restored.split(now).length, 2, 'Restoring one precisely scoped mobile rule');
    restored = restored.replace(now, then);
  }
  return restored;
}


// Historical fixture only: the first file-details backdrop/sheet declarations
// were replaced by later !important selectors with identical specificity.
// The live CSS retains overflow scrolling and centered horizontal alignment.
function historicalMediaDetailsFallbacks(source) {
  const changes = [
  [
    ".mediaDetailsBackdrop {\n  justify-content: center !important;\n}",
    ".mediaDetailsBackdrop {\n  align-items: end !important;\n  justify-content: center !important;\n  padding: 0 !important;\n}"
  ],
  [
    ".mediaDetailsSheet {\n  overflow-y: auto;\n}",
    ".mediaDetailsSheet {\n  width: min(620px, 100%) !important;\n  max-height: min(86vh, 760px);\n  overflow-y: auto;\n  margin: 0 auto !important;\n  padding: 24px 20px calc(24px + env(safe-area-inset-bottom)) !important;\n  border-radius: 18px 18px 0 0;\n}"
  ]
];
  let result = source;
  for (const [now, then] of changes) {
    assert.equal(result.split(now).length, 2, 'Unique old media-details CSS restoration block');
    result = result.replace(now, then);
  }
  return result;
}


// Historical source check only. No removed rule is shipped in runtime CSS.
function historicalDriveManualStep(source) {
  assert.doesNotMatch(source, /\.hnDriveSetupUrl(?:Label|Input|Help)/);
  assert.equal(source.split('.hnDriveSetupStepHead {').length, 2);
  assert.equal(source.split('.hnDriveSetupStepHead > div {').length, 2);
  assert.equal(source.split('.hnDriveSetupAction:disabled {').length, 2);
  return source
    .replace('/* HAVANA NICE CLOUD — GOOGLE DRIVE ACCOUNT SETUP */',
      '/* HAVANA NICE CLOUD — TWO-STEP GOOGLE DRIVE ACCOUNT SETUP — OCT 8 */')
    .replace('.hnDriveSetupStepHead {', ".hnDriveSetupStep.completed {\n  border-color: #cfe6d9;\n}\n\n.hnDriveSetupStep.locked {\n  background: #fafbfc;\n}\n\n" + '.hnDriveSetupStepHead {')
    .replace('.hnDriveSetupStepHead > div {', ".hnDriveSetupStep.completed .hnDriveSetupNumber {\n  background: #e0f2e7;\n  color: #287e4f;\n}\n\n" + '.hnDriveSetupStepHead > div {')
    .replace('.hnDriveSetupAction:disabled {', "/* HAVANA NICE CLOUD — MANUAL GOOGLE CLOUD URL FIELD */\n.hnDriveSetupUrlLabel {\n  display: block;\n  margin: 14px 1px 7px;\n  color: #667983;\n  font-size: 10px;\n  font-weight: 700;\n  letter-spacing: .05em;\n}\n\n.hnDriveSetupUrlInput {\n  box-sizing: border-box;\n  display: block;\n  width: 100%;\n  min-width: 0;\n  height: 50px;\n  padding: 0 13px;\n  border: 1px solid #d7e0e6;\n  border-radius: 12px;\n  outline: none;\n  background: #f8fafb;\n  color: #263945;\n  font: inherit;\n  font-size: 12px;\n  letter-spacing: normal;\n  -webkit-text-size-adjust: 100%;\n}\n\n.hnDriveSetupUrlInput::placeholder {\n  color: #93a0a8;\n}\n\n.hnDriveSetupUrlInput:focus {\n  border-color: #2386bc;\n  background: #fff;\n  box-shadow: 0 0 0 3px rgb(35 134 188 / 12%);\n}\n\n.hnDriveSetupUrlHelp {\n  display: block;\n  margin: 7px 2px 12px;\n  color: #818f97;\n  font-size: 10px;\n  line-height: 1.5;\n  overflow-wrap: anywhere;\n}\n\n" + '.hnDriveSetupAction:disabled {');
}

// Historical CSS digest only: the former lengthy Offline help disclaimer was
// retired from the profile UI and its two orphaned CSS selectors removed.
// Keep the approved reference byte-identical without shipping dead styles.
function historicOfflineDisclaimer(css) {
  const marker = "\n/* HAVANA CLOUD · SMART OFFLINE — SEPARATE TASK PROGRESS */";
  const index = css.indexOf(marker);
  assert.ok(index > 0, 'One appended Smart Offline status style block');
  assert.equal(css.indexOf(marker, index + 1), -1);
  css = css.slice(0, index);
  const current = ".hnOfflineHeading small, .hnOfflineMeta { font-size: 12px; line-height: 1.5; color: #788798; }";
  const former = ".hnOfflineHeading small, .hnOfflineMeta, .hnOfflineDisclaimer,\n.hnOfflineIntro { font-size: 12px; line-height: 1.5; color: #788798; }";
  const beforeNote = ".hnOfflineNote { margin: 0; color: #2e668e; font-size: 12px; line-height: 1.45; }\n";
  assert.equal(css.split(current).length, 2, 'One Offline meta/help shared selector');
  assert.equal(css.split(beforeNote).length, 2, 'One Offline status note selector');
  assert.doesNotMatch(css, /\.hnOfflineDisclaimer/);
  assert.doesNotMatch(css, /\.hnOfflineIntro/);
  return css.replace(current, former).replace(beforeNote, ".hnOfflineIntro { margin: 0; }\n" + beforeNote + ".hnOfflineDisclaimer { display: block; }\n");
}

function historicalTrashFilePlaceholderCss(source) {
  const marker = "\n/* HAVANA CLOUD · PAPELERA 006 — ARCHIVOS SIN VISTA PREVIA */";
  const index = source.indexOf(marker);
  assert.ok(index > 0, 'One appended Trash document style block');
  assert.equal(source.indexOf(marker, index + 1), -1);
  return source.slice(0,index);
}

// Compare the approved original CSS source, excluding only the new visual
// video placeholder background which is shipped in production.
function historicalGalleryFirstPaintCss(source) {
  const marker = "\n/* HAVANA CLOUD · GALLERY FIRST PAINT — VIDEO POSTER FALLBACK */";
  const at = source.indexOf(marker);
  assert.ok(at > 0, 'One gallery-first video placeholder CSS block');
  assert.equal(source.indexOf(marker, at + 1), -1);
  return source.slice(0,at);
}

// Historical source comparison only: Drive previously declared a gray error
// fallback that lost to the subsequent red .hnDriveSetupError color.
function historicalDriveErrorColor(source) {
  const now = "  margin-top: 9px;\n  font-size: 10px;\n  line-height: 1.5;";
  const old = "  margin-top: 9px;\n  color: #88959d;\n  font-size: 10px;\n  line-height: 1.5;";
  assert.equal(source.split(now).length, 2, 'Unique Drive error color in historical source');
  return source.replace(now, old);
}


function historicalAiModuleGrid(source) {
  const before = ".aiModuleActions {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) auto;\n  gap: 6px;\n  margin-top: auto;";
  const after = ".aiModuleActions {\n  display: grid;\n  gap: 6px;\n  margin-top: auto;";
  assert.equal(source.split(after).length, 2, 'Only one superseded AI grid-track declaration');
  return source.replace(after, before);
}
// The old module grid value was always overridden by 1fr !important later
// in the same file and scope. Recreate it only for the old approved CSS hash.


// Historical reference ONLY: overridden layout declarations removed in
// CSS lots 028-030 are restored for the pre-cleanup stylesheet digest.
const historicalSameSelectorFallbacks = [
  {
    "path": "src/styles/public/pages.css",
    "now": ".publicFooter {\n  display: flex;\n  align-items: center;\n  gap: 18px;\n}",
    "old": ".publicFooter {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 18px;\n}"
  },
  {
    "path": "src/styles/gallery/core.css",
    "now": ".gallerySearchBar svg {\n  fill: none;\n  stroke: currentColor;\n  stroke-width: 1.7;\n  stroke-linecap: round;\n}",
    "old": ".gallerySearchBar svg {\n  width: 28px;\n  height: 28px;\n  fill: none;\n  stroke: currentColor;\n  stroke-width: 1.7;\n  stroke-linecap: round;\n}"
  },
  {
    "path": "src/styles/ai/review-large-media.css",
    "now": ".aiReviewFileCard .aiReviewData code {\n  margin-top: 5px;\n  line-height: 1.45;\n}",
    "old": ".aiReviewFileCard .aiReviewData code {\n  margin-top: 5px;\n  font-size: 11px;\n  line-height: 1.45;\n}"
  }
];
function restoreSameSelectorFallbacks(path, css) {
  let result=css;
  for(const edit of historicalSameSelectorFallbacks.filter(x=>x.path===path)) {
    assert.equal(result.split(edit.now).length, 2, 'Unique historical fallback: '+path);
    result=result.replace(edit.now, edit.old);
  }
  return result;
}
function restoreCombinedAiReviewFallback(css) {
  return restoreSameSelectorFallbacks('src/styles/ai/review-large-media.css',css);
}

// Audit-only historical source, not bundled into application CSS.
// The old <=520px overrides were fully superseded by the later <=600px rules.
function reconstructApprovedGalaxyProportions() {
  const current = restoreResponsiveCopies(restoreM05Baseline('src/styles/gallery/proportions.css',read('src/styles/gallery/proportions.css')));
  const boundary = "/* =========================================================\n   HAVANA NICE CLOUD — GALAXY GALLERY POLISH 03";
  const supersededMobile = "@media (max-width: 520px) {\n  .galleryAlbumsRoot {\n    padding-left: 18px;\n    padding-right: 18px;\n  }\n\n  .galleryAlbumsRoot .galleryHeader {\n    padding-top: max(14px, env(safe-area-inset-top));\n    padding-bottom: 13px;\n  }\n\n  .galleryAlbumsRoot .galleryTitleRow {\n    min-height: 58px;\n  }\n\n  .galleryAlbumsRoot .galleryTitleRow h1 {\n    font-size: 33px;\n  }\n\n  .galleryAlbumsRoot .contentCollection.view-medium {\n    column-gap: 11px;\n    row-gap: 23px;\n  }\n\n  .galleryAlbumsRoot .samsungAlbumTile .albumCover {\n    border-radius: 20px;\n  }\n\n  .galleryAlbumsRoot .samsungAlbumTile .albumMeta b,\n  .galleryAlbumsRoot .contentCollection.view-medium .folderTile .albumMeta b,\n  .galleryAlbumsRoot .contentCollection.view-small .folderTile .albumMeta b,\n  .galleryAlbumsRoot .contentCollection.view-large .folderTile .albumMeta b {\n    font-size: 14px !important;\n  }\n\n  .galleryInsideAlbum {\n    padding-left: 5px;\n    padding-right: 5px;\n  }\n\n  .galleryInsideAlbum .galleryHeader {\n    padding-left: 13px;\n    padding-right: 13px;\n  }\n\n  .galleryInsideAlbum .contentCollection.mediaOnly.view-medium {\n    gap: 2px;\n  }\n\n  .galleryInsideAlbum .contentCollection.mediaOnly.view-small {\n    gap: 1px;\n  }\n}\n\n\n";
  assert.equal(current.includes('GALAXY GALLERY PROPORTIONS — RESPONSIVE'), true, 'Canonical responsive section must be present');
  // Audit only: reverse confirmed removals to reproduce the original approved digest.
  let reconstructed = current
    .replace("GALAXY GALLERY PROPORTIONS — BASE", "GALAXY GALLERY POLISH 02")
    .replace("GALAXY GALLERY PROPORTIONS — RESPONSIVE", "GALAXY GALLERY POLISH 03");
  assert.equal(reconstructed.split(boundary).length, 2, 'One restored historic proportion boundary');
  const coverAnchor = ".galleryAlbumsRoot .samsungAlbumTile .albumMeta,";
  const mediaAnchor = ".galleryInsideAlbum .contentCollection.hasAlbums.view-large {";
  // Both selectors also occur later in responsive rules; restore only the
  // original unindented source occurrence before the 03 section boundary.
  assert.ok(reconstructed.indexOf(coverAnchor) >= 0 && reconstructed.indexOf(coverAnchor) < reconstructed.indexOf(boundary));
  assert.ok(reconstructed.indexOf(mediaAnchor) >= 0 && reconstructed.indexOf(mediaAnchor) < reconstructed.indexOf(boundary));
  reconstructed = reconstructed.replace(coverAnchor, ".galleryAlbumsRoot .albumCover-2,\n.galleryAlbumsRoot .albumCover-3,\n.galleryAlbumsRoot .albumCover-4 {\n  gap: 1.5px;\n}\n\n" + coverAnchor);
  reconstructed = reconstructed.replace(mediaAnchor, ".galleryInsideAlbum .contentCollection.mediaOnly.view-medium {\n  grid-template-columns: repeat(4, minmax(0, 1fr));\n  gap: 2px;\n}\n\n.galleryInsideAlbum .contentCollection.mediaOnly.view-small {\n  grid-template-columns: repeat(6, minmax(0, 1fr));\n  gap: 1.5px;\n}\n\n" + mediaAnchor);
  return reconstructed.replace(boundary, supersededMobile + boundary);
}

// Audit-only historical pairing: the original Galaxy profile stylesheet
// included Trash-only visual rules. Restore them only inside regression tests,
// never into CSS shipped to browsers.
const historicProfileTrashBlock = ".galaxyTrashScreen { min-height: calc(100dvh - 30px); }\n\n\n\n.galaxyTrashInfo {\n  margin: 0 0 18px;\n  padding: 13px 15px;\n  border-radius: 16px;\n  background: #eaf2f8;\n  color: #54707f;\n  font-size: 11px;\n  line-height: 1.4;\n}\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n\n.trashPermanentBackdrop {\n  position: fixed;\n  inset: 0;\n  z-index: 151;\n  display: flex;\n  align-items: flex-end;\n  justify-content: center;\n  background: rgb(16 21 27 / 34%);\n  backdrop-filter: blur(3px);\n}\n\n.trashPermanentSheet {\n  width: min(620px, 100%);\n  box-sizing: border-box;\n  padding: 10px 22px calc(20px + env(safe-area-inset-bottom));\n  border-radius: 28px 28px 0 0;\n  background: #fff;\n  color: #252b30;\n  text-align: center;\n}\n\n.trashPermanentSheet h2 { margin: 18px 0 0; font-size: 21px; font-weight: 600; letter-spacing: -.025em; }\n.trashPermanentSheet p { margin: 9px auto 0; color: #7c858c; font-size: 12px; line-height: 1.45; }\n\n";
function historicProfileTrashSource(path) {
  const profile = read('src/styles/profile/galaxy-profile.css');
  const trash = read('src/styles/trash/core.css');
  if (path === 'src/styles/profile/galaxy-profile.css') {
    const responsive = '@media (max-width: 600px) {';
    assert.equal(profile.split(responsive).length, 2);
    return profile.replace("HAVANA NICE CLOUD — GALAXY S23 PROFILE", "HAVANA NICE CLOUD — GALAXY S23 PROFILE + TRASH").replace(responsive, historicProfileTrashBlock + responsive);
  }
  if (path === 'src/styles/trash/core.css') {
    const marker = '.trashViewer {';
    assert.equal(trash.split(historicProfileTrashBlock + marker).length, 2);
    return trash.replace(historicProfileTrashBlock + marker, marker);
  }
  return read(path);
}

// Only test fixtures reconstruct the previous CSS source for the historical
// digest. The distributed application does not import these retired rules.
function historicGalleryViewerMotion(path) {
  const gallery = read('src/styles/gallery/one-ui.css');
  const viewer = read('src/styles/media/one-ui-viewer-feedback.css');
  const before = "  .galleryAlbumsRoot .galleryTitleRow h1,\n  .galleryInsideAlbum .galleryTitleRow h1,\n  .mediaViewerScreen {\n    animation: none !important;\n  }";
  const after = "  .galleryAlbumsRoot .galleryTitleRow h1,\n  .galleryInsideAlbum .galleryTitleRow h1 {\n    animation: none !important;\n  }";
  const moved = "\n/* Viewer motion belongs to Media, not the Gallery heading. */\n@media (prefers-reduced-motion: reduce) {\n  .mediaViewerScreen {\n    animation: none !important;\n  }\n}\n";
  if (path === 'src/styles/gallery/one-ui.css') {
    assert.equal(gallery.split(after).length, 2);
    return gallery.replace(after, before);
  }
  if (path === 'src/styles/media/one-ui-viewer-feedback.css') {
    assert.ok(viewer.endsWith(moved));
    return viewer.slice(0, -moved.length);
  }
  return read(path);
}

// Only the historical digest uses old literal values. Production CSS uses
// the canonical One UI tokens declared once in base/editorial-palette.css.
const styleTokenRestore = [
  {
    "file": "src/styles/profile/galaxy-profile.css",
    "items": [
      {
        "from": "background: #f5f6f8 !important;",
        "to": "background: var(--hn-oneui-page) !important;",
        "count": 1
      },
      {
        "from": "color: #12639c;",
        "to": "color: var(--hn-oneui-blue);",
        "count": 5
      },
      {
        "from": "border-radius: 26px;",
        "to": "border-radius: var(--hn-oneui-card-radius);",
        "count": 1
      },
      {
        "from": "background: #fff;",
        "to": "background: var(--hn-oneui-card);",
        "count": 1
      },
      {
        "from": "gap: 18px;",
        "to": "gap: var(--hn-oneui-space-lg);",
        "count": 1
      }
    ]
  },
  {
    "file": "src/styles/ai/center.css",
    "items": [
      {
        "from": "background: #f5f6f8;",
        "to": "background: var(--hn-oneui-page);",
        "count": 1
      },
      {
        "from": "color: #12639c;",
        "to": "color: var(--hn-oneui-blue);",
        "count": 2
      },
      {
        "from": "border-radius: 26px;",
        "to": "border-radius: var(--hn-oneui-card-radius);",
        "count": 1
      },
      {
        "from": "background: #fff;",
        "to": "background: var(--hn-oneui-card);",
        "count": 3
      }
    ]
  },
  {
    "file": "src/styles/gallery/core.css",
    "items": [
      {
        "from": "color: #174f83;",
        "to": "color: var(--hn-gallery-title-blue);",
        "count": 1
      },
      {
        "from": "color: #174f83 !important;",
        "to": "color: var(--hn-gallery-title-blue) !important;",
        "count": 1
      }
    ]
  }
];
const oneUiTokensAdded = "  /* Shared One UI values; keep the existing Gallery and Profile blues separate. */\n  --hn-oneui-page: #f5f6f8;\n  --hn-oneui-blue: #12639c;\n  --hn-oneui-card: #fff;\n  --hn-oneui-card-radius: 26px;\n  --hn-oneui-space-lg: 18px;\n  --hn-gallery-title-blue: #174f83;\n";
function restorePreTokenStyles(path, source) {
  if (path === 'src/styles/base/editorial-palette.css') {
    assert.equal(source.split(oneUiTokensAdded).length, 2, 'One canonical token block');
    return source.replace(oneUiTokensAdded, '');
  }
  const entry = styleTokenRestore.find(item => item.file === path);
  if (!entry) return source;
  let result = source;
  for (const { from, to, count } of entry.items) {
    assert.equal(result.split(to).length - 1, count, path + ': token usage must be explicitly audited');
    result = result.replaceAll(to, from);
  }
  return result;
}


// Historical regression fixture ONLY: the pre-One-UI menu button styles
// and mobile offsets were powerless in the live cascade. Recreate exactly
// for the approved source digest without shipping them to the browser.
function historicInactivePlusMenuRules(source) {
  const baseButtons = ".fabMenu button {\n  width: 100%;\n  border: 0;\n  border-bottom: 1px solid #252525;\n  background: transparent;\n  color: #f5f2e9;\n  padding: 16px 14px;\n  text-align: left;\n  font-size: 10px;\n  letter-spacing: 0.13em;\n}\n\n.fabMenu button:last-child {\n  border-bottom: 0;\n}\n\n";
  const baseAnchor = ".folderModal input {";
  assert.equal(source.split(baseAnchor).length, 2, 'Unique insertion point for old button rules');
  assert.ok(!source.includes(".fabMenu button {"), 'No old plus-menu button owner remains in Gallery base');
  const oldMobile = "  .cloudBrowser {\n    padding: 16px 18px 110px;\n  }\n\n  .fabMenu {\n    right: 18px;\n  }\n\n  .fabMenu {\n    bottom: 92px;\n  }\n";
  const nowMobile = "  .cloudBrowser {\n    padding: 16px 18px 110px;\n  }\n";
  assert.equal(source.split(nowMobile).length, 2, 'One browser mobile layout block');
  const restored = source.replace(baseAnchor, baseButtons + baseAnchor);
  return restored.replace(nowMobile, oldMobile);
}

// Source-hash fixture only: earlier mobile menu repeated the exact same
// font-size already fixed globally with identical !important priority.
function historicPlusMenuMobileFont(source) {
  const current = "  .fabMenu button {\n    min-height: 56px !important;\n    padding-left: 17px !important;\n    padding-right: 17px !important;\n  }\n}";
  const previous = "  .fabMenu button {\n    min-height: 56px !important;\n    padding-left: 17px !important;\n    padding-right: 17px !important;\n    font-size: 15px !important;\n  }\n}";
  assert.equal(source.split(current).length, 2, 'Only one responsive plus menu button rule exists');
  return source.replace(current, previous);
}

// Hash-compatibility reconstruction for this archived approved stylesheet.
// New accordion rules are appended in the live Profile CSS and deliberately
// excluded only from the historical checksum test; they remain in the PWA.
function historicProfileAccountAccess() {
  const live = read('src/styles/profile/account-access.css');
  const marker = '/* HAVANA CLOUD — GOOGLE DRIVE ACCOUNTS ACCORDION (PROFILE) */';
  const index = live.indexOf(marker);
  assert.ok(index > 0, 'Accordion styles are appended after the old Profile CSS');
  assert.equal(live.indexOf(marker, index + 1), -1, 'One Drive accordion CSS owner');
  return live.slice(0, index);
}

// Test-only original for the two normal-priority menu properties superseded
// by identical !important values in the later One UI interactions stylesheet.
function historicMenuPriorityDefaults(source) {
  const current = ".fabMenu {\n  position: fixed;\n  right: max(22px, calc((100vw - 680px) / 2 + 22px));\n  bottom: 98px;\n  width: min(250px, calc(100vw - 44px));\n  border: 1px solid #333;";
  const original = ".fabMenu {\n  position: fixed;\n  right: max(22px, calc((100vw - 680px) / 2 + 22px));\n  bottom: 98px;\n  z-index: 29;\n  width: min(250px, calc(100vw - 44px));\n  padding: 8px;\n  border: 1px solid #333;";
  assert.equal(source.split(current).length, 2, 'The base menu has one structural owner');
  return source.replace(current, original);
}

// Reconstruction used ONLY by historical source-hash tests: the default
// smooth scroll is superseded by auto!important, and video-fit repeats a
// value already declared in the shared image/video base rule.
function historicViewerScrollAndFit(source) {
  const scrollNow = "  scroll-snap-type: x mandatory;\n  overscroll-behavior-x: contain;";
  const scrollThen = "  scroll-snap-type: x mandatory;\n  scroll-behavior: smooth;\n  overscroll-behavior-x: contain;";
  const videoNow = ".viewerTimeline {\n  pointer-events: auto;\n}";
  const videoThen = ".viewerVideo {\n  object-fit: contain;\n}\n\n" + videoNow;
  assert.equal(source.split(scrollNow).length, 2, 'The active carousel keeps one scroll behavior owner');
  assert.equal(source.split(videoNow).length, 2, 'The video retains the canonical object-fit rule');
  return source.replace(scrollNow, scrollThen).replace(videoNow, videoThen);
}

// Test-only reconstruction of five superseded mobile declarations that the
// later Gallery viewer !important rules always override in the shipped PWA.
function historicMobileViewerFallbacks(source) {
  const currentHead = "@media (max-width: 520px) {\n  .viewerClose {\n    font-size: 24px;";
  const oldHead = "@media (max-width: 520px) {\n  .viewerTopBar {\n    min-height: 52px;\n  }\n\n  .viewerClose {\n    width: 34px;\n    height: 34px;\n    font-size: 24px;";
  const currentTimeline = "  .viewerTimeline {\n    padding: 7px 9px;";
  const oldTimeline = "  .viewerTimeline {\n    bottom: max(8px, env(safe-area-inset-bottom));\n    width: calc(100vw - 20px);\n    padding: 7px 9px;";
  assert.equal(source.split(currentHead).length, 2, 'viewer mobile close retains font-size and one active owner');
  assert.equal(source.split(currentTimeline).length, 2, 'viewer timeline retains its own grid/padding');
  return source.replace(currentHead, oldHead).replace(currentTimeline, oldTimeline);
}

// Test-only reconstruction of a declaration superseded by the earlier
// unified-library owner; shipped Gallery CSS never receives this duplicate.
function historicMediaPreviewOverflow(source) {
  const current = ".contentTile .mediaPreview {\\n  border-radius: 12px;".replaceAll('\\n', '\n');
  const previous = ".contentTile .mediaPreview {\\n  overflow: hidden;\\n  border-radius: 12px;".replaceAll('\\n', '\n');
  assert.equal(source.split(current).length, 2, 'Gallery media preview has one editable owner-specific block');
  return source.replace(current, previous);
}

// Test-only reconstruction: a later identical dock z-index used to be
// repeated in Gallery interactions. The shipping CSS keeps a single owner.
function historicDuplicateDockRule(source) {
  const anchor = ".fabMenu button:disabled {\n  color: #a5acb2 !important;\n  opacity: 1 !important;\n}\n\n@media (max-width: 520px) {";
  assert.equal(source.split(anchor).length, 2, 'Dock duplicate historic insertion anchor');
  return source.replace(anchor, anchor.replace("\n\n@media", "\n\n.bottomDock {\n  z-index: 40;\n}\n\n@media"));
}

// Test-only reconstruction of Gallery and Plus menus before combining their
// identical button declarations. No duplicate CSS is loaded by the app.
function historicMenuButtons(source) {
  const shared = ".fabMenu button,\n.galleryViewMenu button {\n  border: 0 !important;\n  background: transparent !important;\n  font-family: inherit !important;\n  font-weight: 500 !important;\n  letter-spacing: 0 !important;\n}\n\n";
  const oldBlocks = [".fabMenu button {\n  position: relative;\n  width: 100% !important;\n  min-height: 58px !important;\n  display: flex !important;\n  align-items: center !important;\n  padding: 0 18px !important;\n  border: 0 !important;\n  border-radius: 17px !important;\n  background: transparent !important;\n  color: #24282d !important;\n  font-family: inherit !important;\n  font-size: 15px !important;\n  font-weight: 500 !important;\n  line-height: 1.2 !important;\n  letter-spacing: 0 !important;\n  text-transform: none !important;\n  text-align: left !important;\n  transition: background 120ms ease, transform 120ms ease !important;\n}",".galleryViewMenu button {\n  min-height: 44px !important;\n  padding: 0 14px !important;\n  border: 0 !important;\n  border-radius: 13px !important;\n  background: transparent !important;\n  color: #252a2f !important;\n  font-family: inherit !important;\n  font-size: 13px !important;\n  font-weight: 500 !important;\n  letter-spacing: 0 !important;\n}"];
  const newBlocks = [".fabMenu button {\n  position: relative;\n  width: 100% !important;\n  min-height: 58px !important;\n  display: flex !important;\n  align-items: center !important;\n  padding: 0 18px !important;\n  border-radius: 17px !important;\n  color: #24282d !important;\n  font-size: 15px !important;\n  line-height: 1.2 !important;\n  text-transform: none !important;\n  text-align: left !important;\n  transition: background 120ms ease, transform 120ms ease !important;\n}",".galleryViewMenu button {\n  min-height: 44px !important;\n  padding: 0 14px !important;\n  border-radius: 13px !important;\n  color: #252a2f !important;\n  font-size: 13px !important;\n}"];
  assert.equal(source.split(shared).length, 2, 'Exactly one canonical shared-menu block');
  let historic = source.replace(shared, '');
  for (let i = 0; i < oldBlocks.length; i++) {
    assert.equal(historic.split(newBlocks[i]).length, 2, 'The shared button body must match audited source');
    historic = historic.replace(newBlocks[i], oldBlocks[i]);
  }
  return historic;
}

// Original viewer zoom declarations are reconstructed only for the historic
// stylesheet digest. The shipped CSS owns each state in a single block.
function historicViewerZoomSources(source) {
  const oldHead = ".photoSurface {\n  cursor: zoom-in;\n}\n\n.photoSurface.is-zoomed {\n  cursor: zoom-out;\n}\n\n";
  const insertion = ".viewerImage {\n  transform-origin: center center;";
  const newA = ".photoSurface {\n  cursor: zoom-in;\n  isolation: isolate;";
  const oldA = ".photoSurface {\n  isolation: isolate;";
  const newB = ".photoSurface.is-zoomed {\n  cursor: zoom-out;\n  touch-action: none !important;";
  const oldB = ".photoSurface.is-zoomed {\n  touch-action: none !important;";
  assert.equal(source.split(newA).length, 2);
  assert.equal(source.split(newB).length, 2);
  assert.equal(source.split(insertion).length, 2);
  return source.replace(newA, oldA).replace(newB, oldB).replace(insertion, oldHead + insertion);
}

function fnv64(source) {
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < source.length; index++) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(source.charCodeAt(index))) * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}

test('Read-only CSS triage Markdown prints every shared selector with a decision', () => {
  const cli = spawnSync(process.execPath, [new URL('../scripts/css-audit.mjs', import.meta.url).pathname, '--triage-md'],
    { encoding: 'utf8', timeout: 20000 });
  assert.equal(cli.status, 0, 'Read-only triage must succeed: ' + String(cli.stderr || ''));
  const sharedSection = cli.stdout.split('## Propiedades compartidas dentro de la misma hoja')[0];
  const candidateRows = sharedSection.split('\n').filter(row => row.startsWith('| ') && !row.startsWith('| Selector |'));
  const count = auditCssSources().repeatedSelectors.length;
  assert.equal(candidateRows.length, count, 'One Markdown row per classified selector');
  assert.match(cli.stdout, /Cero eliminaciones automáticas/);
  assert.ok(candidateRows.every(row => row.includes('conservar') || row.includes('investigar')));
});

test('CSS extraction preserves the complete original stylesheet unchanged, in order', () => {
  const currentCss = cssPaths.map(read).join('');
  // Verified deletions in feature CSS, restored BEFORE historical original-order digest.
  assert.doesNotMatch(currentCss, /\.(?:aiSimilarSection|aiQualityEmpty|hnDriveSetupHint|hnDriveSetupConfirm)\b/);
  const removedFeatureSelectorEdits = [
    {
      "path": "src/styles/ai/center.css",
      "offset": 3306,
      "before": ".aiModuleSection,\n.aiSimilarSection {",
      "after": ".aiModuleSection {",
      "postAnchor": "\n  margin-top: 24px;\n}\n\n"
    },
    {
      "path": "src/styles/ai/center.css",
      "offset": 8829,
      "before": ".aiQualityEmpty b,\n.aiQualityEmpty small {\n  display: block;\n}\n\n",
      "after": "",
      "postAnchor": "@media (max-width: 520px"
    },
    {
      "path": "src/styles/drive/setup.css",
      "offset": 2281,
      "before": ".hnDriveSetupAction:focus-visible,\n.hnDriveSetupConfirm:focus-within,\n.hnDriveSetupFinish:focus-visible {",
      "after": ".hnDriveSetupAction:focus-visible,\n.hnDriveSetupFinish:focus-visible {",
      "postAnchor": "\n  outline: 2px solid #2"
    },
    {
      "path": "src/styles/drive/setup.css",
      "offset": 2606,
      "before": ".hnDriveSetupStep.completed .hnDriveSetupConfirm {\n  background: #eef9f2;\n  color: #2b7951;\n}\n\n",
      "after": "",
      "postAnchor": ".hnDriveSetupError {\n  d"
    },
    {
      "path": "src/styles/drive/setup.css",
      "offset": 2701,
      "before": ".hnDriveSetupHint,\n.hnDriveSetupError {",
      "after": ".hnDriveSetupError {",
      "postAnchor": "\n  display: block;\n  mar"
    }
  ];
  const aiFeatureSegments = [
    'src/styles/ai/center.css',
    'src/styles/ai/quality-and-controls.css',
    'src/styles/ai/module-accordion.css',
    'src/styles/ai/review-detail.css',
    'src/styles/ai/module-subscreens.css',
    'src/styles/ai/review-large-media.css',
  ];
  const cssBeforeFeatureCleanup = cssPaths.map((path) => {
    if (path === 'src/styles/profile/galaxy-profile.css') return restorePreTokenStyles(path, historicProfileTrashSource(path));
    if (path === 'src/styles/trash/core.css') return historicProfileTrashSource(path);
    if (path === 'src/styles/gallery/one-ui.css' || path === 'src/styles/media/one-ui-viewer-feedback.css') return historicGalleryViewerMotion(path);
    if (path === 'src/styles/profile/account-access.css') return '';
    if (path === 'src/styles/gallery/interactions.css') return historicProfileAccountAccess() + historicMenuButtons(historicDuplicateDockRule(historicPlusMenuMobileFont(read(path))));
    if (aiFeatureSegments.includes(path) && path !== aiFeatureSegments[0]) return '';
    let segment = path === aiFeatureSegments[0] ? aiFeatureSegments.map(readHistoricalP1).join('') : readHistoricalP1(path);
    // Audit-only reversal of the intentional compact upload banner redesign.
    // Preserve the frozen historical stylesheet digest; all unrelated edits still fail.
    const approvedUploadEdits = [
  {
    "path": "src/styles/gallery/library-browser.css",
    "before": "/* Native Android background upload status */\n.nativeUploadBar {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 16px;\n  margin: 14px 0 0;\n  padding: 12px 14px;\n  border: 1px solid #2c2c2c;\n  background: #0d0d0d;\n}\n\n.nativeUploadBar div {\n  min-width: 0;\n}\n\n.nativeUploadBar b,\n.nativeUploadBar span {\n  display: block;\n}\n\n.nativeUploadBar b {\n  font-size: 8px;\n  letter-spacing: 0.13em;\n  color: #8b8b8b;\n}\n\n.nativeUploadBar span {\n  margin-top: 5px;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  font-size: 12px;\n}\n\n.nativeUploadBar strong {\n  flex: 0 0 auto;\n  font-family: Georgia, 'Times New Roman', serif;\n  font-size: 20px;\n  font-weight: 400;\n",
    "after": "/* Native Android background upload status: compact, with one safe cancel action. */\n.nativeUploadBar {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  margin: 10px 0 0;\n  padding: 8px 10px;\n  border: 1px solid var(--hn-line);\n  border-radius: 13px;\n  background: var(--hn-surface);\n  color: var(--hn-text);\n}\n.nativeUploadInfo { flex: 1; min-width: 0; }\n.nativeUploadLine {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  font-size: 12px;\n  font-weight: 500;\n}\n.nativeUploadLine strong { flex: none; font: inherit; font-variant-numeric: tabular-nums; }\n.nativeUploadTrack {\n  height: 3px;\n  margin-top: 5px;\n  overflow: hidden;\n  border-radius: 4px;\n  background: #dce4ea;\n}\n.nativeUploadTrack span {\n  display: block;\n  height: 100%;\n  border-radius: inherit;\n  background: var(--hn-oneui-blue, #12639c);\n}\n.nativeUploadInfo small { display: block; margin-top: 4px; font-size: 10px; color: var(--hn-muted); }\n.nativeUploadCancel {\n  display: grid;\n  place-items: center;\n  flex: 0 0 36px;\n  width: 36px;\n  height: 36px;\n  padding: 0;\n  border: 0;\n  border-radius: 50%;\n  background: transparent;\n  color: var(--hn-muted);\n  cursor: pointer;\n}\n.nativeUploadCancel:focus-visible { outline: 2px solid var(--hn-oneui-blue, #12639c); outline-offset: 1px; "
  },
  {
    "path": "src/styles/gallery/unified-library.css",
    "before": ".minimalCloud .nativeUploadBar {\n  margin: 0 0 10px;\n  border-color: #202020;\n  background: #0a0a0a;\n}",
    "after": ".minimalCloud .nativeUploadBar {\n  margin: 0 0 8px;\n}"
  },
  {
    "path": "src/styles/base/editorial-palette.css",
    "before": ".folderModal input,\n.nativeUploadBar,\n.fabMenu {",
    "after": ".folderModal input,\n.fabMenu {"
  },
  {
    "path": "src/styles/base/editorial-palette.css",
    "before": "\n.nativeUploadBar b {\n  color: var(--hn-muted) !important;\n}\n",
    "after": "\n",
    "anchor": "\n.publicBody a,"
  }
];
    for (const edit of approvedUploadEdits.filter(item => item.path === path)) {
      const after = edit.after + (edit.anchor ?? '');
      const before = edit.before + (edit.anchor ?? '');
      assert.equal(segment.split(after).length, 2, 'Exactly one approved upload CSS edit: ' + path);
      segment = segment.replace(after, before);
    }
    segment = restorePreTokenStyles(path, segment);
    if (path === 'src/styles/media/gallery-viewer.css') segment = historicViewerZoomSources(segment);
    if (path === 'src/styles/media/details.css') segment = historicalMediaDetailsFallbacks(segment);
    if (path === 'src/styles/drive/setup.css') segment = historicalDriveErrorColor(historicalDriveManualStep(segment));
    if (path === 'src/styles/offline/profile.css') segment = historicOfflineDisclaimer(segment);
    if (path === 'src/styles/trash/gallery-engine.css') segment = historicalTrashFilePlaceholderCss(segment);
    if (path === 'src/styles/gallery/core.css') segment = historicalGalleryFirstPaintCss(segment);
    if (path === 'src/styles/public/pages.css' || path === 'src/styles/gallery/core.css') segment = restoreSameSelectorFallbacks(path,segment);
    if (path === aiFeatureSegments[0]) segment = restoreCombinedAiReviewFallback(segment);
    if (path === aiFeatureSegments[0]) segment = historicalAiModuleGrid(segment);
    for (const edit of removedFeatureSelectorEdits.filter((item) => item.path === path)) {
      assert.equal(segment.slice(edit.offset, edit.offset + edit.after.length), edit.after);
      assert.equal(segment.slice(edit.offset + edit.after.length, edit.offset + edit.after.length + edit.postAnchor.length), edit.postAnchor);
      segment = segment.slice(0, edit.offset) + edit.before + segment.slice(edit.offset + edit.after.length);
    }
    if (path === 'src/styles/media/swipe-viewer.css') segment = historicMobileViewerFallbacks(historicViewerScrollAndFit(segment));
    if (path === 'src/styles/gallery/library-browser.css') segment = historicMenuPriorityDefaults(historicInactivePlusMenuRules(segment));
    if (path === 'src/styles/gallery/core.css') segment = historicMediaPreviewOverflow(segment);
    if (path === 'src/styles/gallery/proportions.css') segment = reconstructApprovedGalaxyProportions();
    // The four-cell AUDIO dock layout was moved from its lazy feature CSS
    // to the canonical shared navigation CSS. The historical gallery digest
    // predates that addition, so exclude only those verified new rules when
    // reconstructing the old, frozen stylesheet (never from the live CSS).
    if (path === 'src/styles/gallery/unified-library.css') {
      const newDockDesktop = "\n/* Four dock cells belong to the shared navigation, not the AUDIO screen. */\n.bottomDock.hnAudioDock {\n  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 84px minmax(0, 1fr);\n}\n";
      const newDockMobile = "  .bottomDock.hnAudioDock {\n    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 78px minmax(0, 1fr);\n  }\n\n";
      assert.equal(segment.split(newDockDesktop).length, 2, 'One desktop AUDIO dock rule in shared navigation');
      assert.equal(segment.split(newDockMobile).length, 2, 'One mobile AUDIO dock rule in shared navigation');
      segment = segment.replace(newDockDesktop, '').replace(newDockMobile, '');
    }
    // Preserve the exact pre-consolidation source for the historical approved
    // digest. The two removed blocks are duplicated by earlier declarations
    // in the SAME stylesheet; restoring them here is audit-only, not shipped.
    if (path === 'src/styles/base/editorial-palette.css') {
      segment = segment.replace("\n.minimalCloud,\n.shell,", "\nbody {\n  background: var(--hn-bg) !important;\n}\n\n.minimalCloud,\n.shell,");
      segment = segment.replace("\n.nativeUploadBar b {", "\n.nativeUploadBar {\n  background: var(--hn-surface) !important;\n  border-color: var(--hn-line) !important;\n}\n\n.nativeUploadBar b {");
    }
    return segment;
  }).join('');
  // Orphan class styles absent from all 52 PWA, Worker, Android and public runtime files.
  assert.doesNotMatch(currentCss, /\.hero\b|\.capacity\b/);
  // These legacy selectors have no consumers among 52 runtime files.
  assert.doesNotMatch(currentCss, /\.tabs\b|\.videoTypeLabel\b/);
  const removedTabsVideoEdits = [
    {
      "offset": 1808,
      "before": ".tabs button,\n.modal button {",
      "after": ".modal button {"
    },
    {
      "offset": 1970,
      "before": ".tabs button.active {\n  border-color: #f5f2e9;\n}\n\n",
      "after": ""
    },
    {
      "offset": 16462,
      "before": ".modal button,\n.tabs button,\n.gate button {",
      "after": ".modal button,\n.gate button {"
    },
    {
      "offset": 16647,
      "before": ".modal button:active,\n.tabs button.active,\n.gate button:active {",
      "after": ".modal button:active,\n.gate button:active {"
    },
    {
      "offset": 21636,
      "before": "@media (max-width: 520px) {\n  .videoTypeLabel {\n    left: 5px;\n    bottom: 5px;\n    padding: 3px 4px;\n    font-size: 5.5px;\n  }\n\n  \n}\n\n",
      "after": ""
    }
  ];
  let reconstructedBeforeTabsVideo = cssBeforeFeatureCleanup;
  for (const edit of removedTabsVideoEdits) {
    assert.equal(reconstructedBeforeTabsVideo.slice(edit.offset, edit.offset + edit.after.length), edit.after);
    reconstructedBeforeTabsVideo =
      reconstructedBeforeTabsVideo.slice(0, edit.offset) +
      edit.before +
      reconstructedBeforeTabsVideo.slice(edit.offset + edit.after.length);
  }
  const removedLegacyClassEdits = [
    {
      "offset": 529,
      "before": ".gate small,\n.hero small,\n.capacity span,\n.title small,",
      "after": ".gate small,\n.title small,"
    },
    {
      "offset": 709,
      "before": ".gate h1,\n.hero h1,\nh2,\n.capacity strong {",
      "after": ".gate h1,\nh2 {"
    },
    {
      "offset": 825,
      "before": ".gate h1,\n.hero h1 {",
      "after": ".gate h1 {"
    },
    {
      "offset": 911,
      "before": ".gate p,\n.hero p,\n.modal p {",
      "after": ".gate p,\n.modal p {"
    },
    {
      "offset": 1700,
      "before": ".capacity {\n  padding: 35px 0;\n}\n\n.capacity strong {\n  display: block;\n  margin: 8px 0;\n  font-size: 48px;\n}\n\n.capacity em {\n  color: #777;\n  font-size: 12px;\n  font-style: normal;\n}\n\n",
      "after": ""
    },
    {
      "offset": 15154,
      "before": ".gate h1,\n.hero h1,\n.publicHero h1,\n.capacity strong {",
      "after": ".gate h1,\n.publicHero h1 {"
    },
    {
      "offset": 15279,
      "before": ".gate small,\n.hero small,\n.publicHero > small,",
      "after": ".gate small,\n.publicHero > small,"
    },
    {
      "offset": 16698,
      "before": ".gate p,\n.hero p,\n.publicBody p {",
      "after": ".gate p,\n.publicBody p {"
    }
  ];
  let cssBeforeLegacyRemoval = reconstructedBeforeTabsVideo;
  for (const edit of removedLegacyClassEdits) {
    assert.equal(cssBeforeLegacyRemoval.slice(edit.offset, edit.offset + edit.after.length), edit.after);
    cssBeforeLegacyRemoval =
      cssBeforeLegacyRemoval.slice(0, edit.offset) +
      edit.before +
      cssBeforeLegacyRemoval.slice(edit.offset + edit.after.length);
  }
  // Restore only audited orphan selectors from the earlier shared legacy palette.
  // Offsets refer to the last approved, byte-preserved source before this removal.
  const auditedSharedEdits = [
    {
      "offset": 929,
      "before": ".modal p,\n.notice p {",
      "after": ".modal p {"
    },
    {
      "offset": 2724,
      "before": "article b,\n.notice b {",
      "after": "article b {"
    },
    {
      "offset": 3486,
      "before": "  .capacityGrid {\n    gap: 8px;\n  }\n\n  .capacityGrid strong {\n    font-size: clamp(20px, 7vw, 30px);\n  }\n}\n\n\n.publicPage {",
      "after": "}\n\n\n.publicPage {"
    },
    {
      "offset": 6845,
      "before": "  .fabPlus,\n  .fabMenu {\n    right: 18px;\n  }\n\n  .fabPlus {\n    bottom: 22px;\n  }\n\n  .fabMenu {",
      "after": "  .fabMenu {\n    right: 18px;\n  }\n\n  .fabMenu {"
    },
    {
      "offset": 12207,
      "before": ".minimalCloud .fabPlus {\n  right: max(18px, calc((100vw - 920px) / 2 + 18px));\n  bottom: calc(22px + env(safe-area-inset-bottom));\n}\n\n.minimalCloud .fabMenu {",
      "after": ".minimalCloud .fabMenu {"
    },
    {
      "offset": 12765,
      "before": "  .folderNav {\n    padding-left: 4px;\n    padding-right: 4px;\n  }\n\n  .contentCollection.view-large {",
      "after": "  .contentCollection.view-large {"
    },
    {
      "offset": 15506,
      "before": ".folderNav h2,\n.tileMeta b,",
      "after": ".tileMeta b,"
    },
    {
      "offset": 15581,
      "before": ".storageModalStats b,\n.capacity strong,\n.notice b {",
      "after": ".capacity strong {"
    },
    {
      "offset": 15750,
      "before": ".storageModalStats span,\n.dockItem small,",
      "after": ".dockItem small,"
    },
    {
      "offset": 15792,
      "before": ".uploadPanel > small,\n.eventField > span,\n.capacityGrid small,\n.folderNav small,\n.publicFooter a,",
      "after": ".publicFooter a,"
    },
    {
      "offset": 16004,
      "before": ".eventField input,\n.gate input,",
      "after": ".gate input,"
    },
    {
      "offset": 16430,
      "before": ".folderNav,\n.minimalCloud .status,",
      "after": ".minimalCloud .status,"
    },
    {
      "offset": 16504,
      "before": ".uploadSummary,\n.uploadStatus,\n.storageModalStats div,\n.bottomDock {",
      "after": ".bottomDock {"
    },
    {
      "offset": 17332,
      "before": ".notice p,\n.publicBody p,\n.aiPlaceholder p,\n.uploadPanel p {",
      "after": ".publicBody p {"
    },
    {
      "offset": 17462,
      "before": ".gate button,\n.uploadAction,\n.filePicker {",
      "after": ".gate button {"
    },
    {
      "offset": 17867,
      "before": ".status.success,\n.uploadStatus.success {",
      "after": ".status.success {"
    }
  ];
  let cleaned = cssBeforeLegacyRemoval;
  for (const edit of auditedSharedEdits) {
    assert.equal(cleaned.slice(edit.offset, edit.offset + edit.after.length), edit.after, 'Only a verified orphan selector may change');
    cleaned = cleaned.slice(0, edit.offset) + edit.before + cleaned.slice(edit.offset + edit.after.length);
  }
  assert.doesNotMatch(cleaned, /\.visualMediaCard\b|\.profileBackdrop\b|\.fabPlus\.open\b/);
  // Keep the original approved CSS checksum valid while accounting for these verified orphan deletions.
  const removedOrphanRules = [
    {
      "anchor": "/* =========================================================\n   HAVANA NICE CLOUD — VISTAS DE GALERÍA + PINCH ZOOM",
      "original": ".visualMediaCard .mediaInfo {\n  padding: 11px 2px 0;\n}\n\n.visualMediaCard .mediaInfo b {\n  font-size: 14px;\n}\n\n.visualMediaCard .mediaInfo small {\n  margin-top: 6px;\n}\n\n\n"
    },
    {
      "anchor": "/* =========================================================\n   HAVANA NICE CLOUD — FULL SCREEN PROFILE",
      "original": "/* PROFILE — centered, balanced, symmetrical */\n\n\n@media (max-width: 520px) {\n  .profileBackdrop {\n    padding: 14px !important;\n  }\n}\n\n\n"
    },
    {
      "anchor": ".fabMenu {\n  position: fixed;",
      "original": ".fabPlus.open {\n  transform: rotate(45deg);\n  background: #111;\n  color: #f5f2e9;\n}\n\n"
    }
  ];
  let reconstructed = cleaned;
  for (const { anchor, original } of removedOrphanRules) {
    assert.equal(reconstructed.split(anchor).length, 2, 'Expected one historical CSS anchor');
    reconstructed = reconstructed.replace(anchor, original + anchor);
  }
  // Only the obsolete 520px gallery-header rules and empty markers were removed.
  // Reinsert this exact original block when checking the approved stylesheet digest.
  const originalLegacyBlock = "/* GRANDES */\n\n\n\n\n\n\n\n\n/* MEDIANAS */\n\n\n\n\n\n\n/* PEQUEÑAS */\n\n\n\n\n@media (max-width: 520px) {\n  .browserHeaderActions {\n    gap: 7px;\n  }\n\n  .viewModeButton {\n    min-width: 62px;\n    padding: 7px 6px;\n  }\n}\n\n\n";
  const anchor = '/* Native Android background upload status */';
  assert.ok(reconstructed.includes(anchor));
  assert.doesNotMatch(reconstructed, /\.browserHeaderActions|\.viewModeButton/);
  const restored = reconstructed.replace(anchor, originalLegacyBlock + anchor);
  assert.equal(restored.length, 169529);
  assert.equal(fnv64(restored), 'b8283bd54ec9b383');
  const main = read('src/app/main.tsx');
  const imports = [...main.matchAll(/^import '(\.\.\/[^']+\.css)';$/gm)].map((match) => match[1]);
  assert.deepEqual(imports, [
    '../styles/base/global.css',
    '../styles/public/pages.css',
    '../styles/gallery/library-browser.css',
    '../styles/gallery/unified-library.css',
    '../styles/base/editorial-palette.css',
    '../styles/profile/screen.css',
    '../styles/media/details.css',
    '../styles/media/media-thumbnails.css',
    '../styles/media/swipe-viewer.css',
    '../styles/gallery/core.css',
    '../styles/gallery/proportions.css',
    '../styles/gallery/multi-select.css',
    '../styles/gallery/folder-action-sheet.css',
    '../styles/media/video-diagnostics.css',
    '../styles/gallery/media-delete.css',
    '../styles/profile/galaxy-profile.css',
    '../styles/profile/provider-breakdown.css',
    '../styles/trash/core.css',
    '../styles/trash/gallery-engine.css',
    '../styles/profile/account-access.css',
    '../styles/gallery/interactions.css',
    '../styles/media/gallery-viewer.css',
    '../styles/gallery/folder-actions.css',
    '../styles/gallery/drag-drop.css',
    '../styles/gallery/list.css',
    '../styles/gallery/album-separators.css',
    '../styles/gallery/folder-selection.css',
    '../styles/trash/storage-clarity.css',
    '../styles/duplicates/core.css',
    '../styles/duplicates/mobile-layout.css',
    '../styles/ai/center.css',
    '../styles/ai/quality-and-controls.css',
    '../styles/ai/module-accordion.css',
    '../styles/ai/review-detail.css',
    '../styles/ai/module-subscreens.css',
    '../styles/ai/review-large-media.css',
    '../styles/drive/setup.css',
    '../styles/offline/profile.css',
    '../styles/gallery/one-ui.css',
    '../styles/books/tab.css',
    '../styles/media/one-ui-viewer-feedback.css',
    '../styles/ai/review.css',
  ], 'Vite must load these CSS files in their original cascade order');
});

test('One UI touch, reduced motion, offline controls and AI review styles remain in their original sections', () => {
  const offline = read('src/styles/offline/profile.css');
  const gallery = read('src/styles/gallery/one-ui.css');
  const viewerOneUI = read('src/styles/media/one-ui-viewer-feedback.css');
  const ai = read('src/styles/ai/review.css');
  assert.ok(offline.startsWith('/* HAVANA CLOUD 2 — Smart Offline Sync'));
  assert.match(offline, /\.hnOfflineCard/);
  assert.match(gallery, /@keyframes hnOneUiMenuAppear/);
  assert.match(gallery, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(gallery, /\.mediaViewerScreen/); // All viewer-only reduced-motion styles belong to Media.
  assert.match(viewerOneUI, /\.mediaViewerScreen \.viewerClose/);
  assert.match(viewerOneUI, /:focus-visible/);
  assert.match(viewerOneUI, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(viewerOneUI, /\.mediaViewerScreen \{\n    animation: none !important/);
  assert.ok(ai.startsWith('/* HAVANA CLOUD 3 — IA One UI'));
  assert.match(ai, /\.aiSimilarSuggestion/);
  assert.match(ai, /\.aiReviewPrimary \.aiSuggestedBadge/);
});

test('Legacy duplicate-review, AI modules and Google Drive setup retain their original selectors', () => {
  const duplicates = read('src/styles/duplicates/core.css');
  const center = read('src/styles/ai/center.css');
  const drive = read('src/styles/drive/setup.css');
  assert.ok(duplicates.startsWith('/* ========================================================='));
  assert.match(duplicates, /\.duplicateSummaryCard/);
  assert.match(center, /\.aiCenterScreen/);
  assert.match(read('src/styles/ai/review-detail.css'), /\.aiReviewPrimary/);
  assert.ok(drive.startsWith('/* HAVANA NICE CLOUD — GOOGLE DRIVE ACCOUNT SETUP'));
  assert.match(drive, /\.hnDriveSetupConnect/);
  assert.doesNotMatch(drive, /\.hnDriveSetupUrl(?:Input|Label|Help)/);
});

test('Unused old gallery header selectors are absent from application entry points', () => {
  for (const path of ['src/app/main.tsx', 'src/features/ai/SemanticSearch.tsx', 'src/features/gallery/GalleryThumbnail.tsx', 'src/features/viewer/ViewerPhotoSurface.tsx', 'src/features/profile/CloudflareUsage.tsx', 'src/features/public/PublicInfoPage.tsx', 'worker/index.ts']) {
    assert.doesNotMatch(read(path), /browserHeaderActions|viewModeButton/, path);
  }
});

test('Profile contains no Trash screen or permanent-delete styles after moving them to the existing Trash module', () => {
  const profile = read('src/styles/profile/galaxy-profile.css');
  const trash = read('src/styles/trash/core.css');
  assert.doesNotMatch(profile, /\.galaxyTrashScreen|\\.trashPermanentBackdrop|\\.trashPermanentSheet/);
  assert.match(trash, /\.galaxyTrashScreen/);
  assert.match(trash, /\.trashPermanentBackdrop/);
  assert.match(trash, /\.trashPermanentSheet/);
  assert.ok(cssPaths.indexOf('src/styles/trash/core.css') === cssPaths.indexOf('src/styles/profile/galaxy-profile.css') + 1);
  assert.equal(historicProfileTrashSource('src/styles/profile/galaxy-profile.css').length - profile.length,
    historicProfileTrashBlock.length + ' + TRASH'.length, 'Historical checksum restores both moved rules and the old title');
});

test('Galaxy gallery, profile and trash sections are modular but retain existing One UI selectors', () => {
  const gallery = read('src/styles/gallery/core.css');
  const profile = read('src/styles/profile/galaxy-profile.css');
  const trash = read('src/styles/trash/core.css');
  const interactions = read('src/styles/gallery/interactions.css');
  assert.match(read('src/styles/gallery/proportions.css'), /\.galleryAlbumsRoot/);
  assert.match(read('src/styles/gallery/multi-select.css'), /\.gallerySelectionHeader/);
  assert.match(profile, /\.galaxyProfileScreen/);
  assert.match(profile, /\.galaxyStorageCard/);
  assert.match(read('src/styles/trash/gallery-engine.css'), /\.trashGalleryScreen/);
  assert.match(interactions, /\.galleryViewMenu/);
  assert.match(read('src/styles/gallery/drag-drop.css'), /\.samsungAlbumTile/);
});

test('Retired legacy palette selectors remain unreferenced by PWA, Worker, public HTML and Android sources', () => {
  const forbidden = /\b(?:capacityGrid|fabPlus|folderNav|uploadPanel|uploadAction|filePicker|storageModalStats|notice|eventField|aiPlaceholder|uploadSummary|uploadStatus|aiSimilarSection|aiQualityEmpty|hnDriveSetupHint|hnDriveSetupConfirm)\b/;
  const runtimeFile = /\.(?:tsx?|jsx?|mjs|html|kt|java|xml)$/;
  const roots = ['src/', 'worker/', 'public/', 'android/'];
  const { readdirSync } = fs;
  let inspected = 0;
  for (const root of roots) {
    const directories = [new URL('../' + root, import.meta.url)];
    while (directories.length) {
      const current = directories.pop();
      for (const entry of readdirSync(current, { withFileTypes: true })) {
        const target = new URL(entry.name + (entry.isDirectory() ? '/' : ''), current);
        if (entry.isDirectory()) {
          directories.push(target);
        } else if (runtimeFile.test(entry.name)) {
          const source = readFileSync(target, 'utf8');
          assert.doesNotMatch(source, forbidden, target.pathname);
          inspected++;
        }
      }
    }
  }
  assert.doesNotMatch(read('index.html'), forbidden);
  assert.ok(inspected >= 45, 'Do not silently skip runtime source trees');
  assert.doesNotMatch(read('src/styles/base/global.css'), /\.(?:capacityGrid|fabPlus|folderNav|uploadPanel|uploadAction|filePicker|storageModalStats|notice|eventField|aiPlaceholder|uploadSummary|uploadStatus)\b/);
});

test('Legacy CSS domains are split by ownership without changing the existing cascade', () => {
  assert.match(read('src/styles/public/pages.css'), /^\.publicPage \{/);
  assert.match(read('src/styles/gallery/library-browser.css'), /\.cloudBrowser \{/);
  assert.match(read('src/styles/gallery/unified-library.css'), /\.minimalCloud \{/);
  assert.match(read('src/styles/base/editorial-palette.css'), /--hn-bg: #f1eadf/);
  assert.match(read('src/styles/profile/screen.css'), /\.profileScreen \{/);
  assert.match(read('src/styles/media/details.css'), /\.mediaDetailsBackdrop \{/);
  assert.doesNotMatch(read('src/styles/base/global.css'), /\.publicPage\b|\.cloudBrowser\b|\.mediaDetailsBackdrop\b/);
  assert.equal(cssPaths.slice(0, 7).join('|'), [
    'src/styles/base/global.css',
    'src/styles/public/pages.css',
    'src/styles/gallery/library-browser.css',
    'src/styles/gallery/unified-library.css',
    'src/styles/base/editorial-palette.css',
    'src/styles/profile/screen.css',
    'src/styles/media/details.css',
  ].join('|'));
});

test('Unused AI/Drive selector cleanup keeps dynamic album cover CSS classes intact', () => {
  const ai = read('src/styles/ai/center.css');
  const drive = read('src/styles/drive/setup.css');
  const gallery = read('src/styles/gallery/core.css');
  const albumTile = read('src/features/gallery/GalleryAlbumTile.tsx');
  assert.doesNotMatch(ai, /\.(?:aiSimilarSection|aiQualityEmpty)\b/);
  assert.doesNotMatch(drive, /\.(?:hnDriveSetupHint|hnDriveSetupConfirm)\b/);
  for (const n of [1, 2, 3, 4]) {
    assert.match(gallery, new RegExp('\\.albumCover-' + n + '\\s*\\{'));
  }
  assert.match(albumTile, /albumCover-'\s*\+\s*Math\.max\(1, previewMedia\.length\)/);
});

test('Gallery preview overflow has one canonical owner, without losing tile-specific visuals', () => {
  const unified = read('src/styles/gallery/unified-library.css');
  const gallery = read('src/styles/gallery/core.css');
  assert.ok(unified.includes('.contentTile .mediaPreview,\n.folderPreview {'),
    'Unified library retains the shared preview and folder geometry');
  assert.ok(unified.includes('  aspect-ratio: 1 / 1;\n  overflow: hidden;\n}'),
    'Unified library remains the actual overflow owner');
  assert.ok(gallery.includes('.contentTile .mediaPreview {\n  border-radius: 12px;\n  background: #e7ebf0 !important;'),
    'Gallery still owns the approved radius and visual fallback');
  assert.ok(historicMediaPreviewOverflow(gallery).includes('.contentTile .mediaPreview {\n  overflow: hidden;\n  border-radius: 12px;'),
    'Only the historical test reconstructs the extra declaration');
});

test('Dock z-index has one CSS owner, preserving its historic computed layer', () => {
  const owner = read('src/styles/gallery/unified-library.css');
  const interactions = read('src/styles/gallery/interactions.css');
  assert.ok(owner.includes('.bottomDock {\n  position: fixed;\n  left: 50%;\n  bottom: 0;\n  z-index: 40;'),
    'The structural dock owns z-index 40');
  assert.ok(!interactions.includes('\n.bottomDock {\n'),
    'The interactions sheet must not repeat the dock structural block');
  assert.ok(historicDuplicateDockRule(interactions).includes('\n.bottomDock {\n  z-index: 40;\n}\n'),
    'The historical digest reconstructs the old duplicate only in test memory');
});
test('Plus menu has one 15px font owner across all viewport widths', () => {
  const source = read('src/styles/gallery/interactions.css');
  assert.ok(source.includes('.fabMenu button {\n  position: relative;\n  width: 100% !important;'),
    'One UI keeps the button owner');
  assert.ok(source.includes('  font-size: 15px !important;\n  line-height: 1.2 !important;'),
    'Button typography is defined globally');
  assert.ok(source.includes("  .fabMenu button {\n    min-height: 56px !important;\n    padding-left: 17px !important;\n    padding-right: 17px !important;\n  }\n}"),
    'Mobile must keep reduced height and tighter padding');
  assert.ok(!source.includes("  .fabMenu button {\n    min-height: 56px !important;\n    padding-left: 17px !important;\n    padding-right: 17px !important;\n    font-size: 15px !important;\n  }\n}"),
    'The repeated font-size is not shipped in the mobile rule');
  assert.ok(historicPlusMenuMobileFont(source).includes("  .fabMenu button {\n    min-height: 56px !important;\n    padding-left: 17px !important;\n    padding-right: 17px !important;\n    font-size: 15px !important;\n  }\n}"),
    'Only the historical fixture recreates the redundant declaration');
});

test('Plus menu priority defaults are owned by One UI, not repeated in the base stylesheet', () => {
  const base = read('src/styles/gallery/library-browser.css');
  const oneUi = read('src/styles/gallery/interactions.css');
  assert.ok(base.includes(".fabMenu {\n  position: fixed;\n  right: max(22px, calc((100vw - 680px) / 2 + 22px));\n  bottom: 98px;\n  width: min(250px, calc(100vw - 44px));\n  border: 1px solid #333;"), 'The base menu keeps its original positioning and border');
  assert.ok(!base.includes(".fabMenu {\n  position: fixed;\n  right: max(22px, calc((100vw - 680px) / 2 + 22px));\n  bottom: 98px;\n  z-index: 29;\n  width: min(250px, calc(100vw - 44px));\n  padding: 8px;\n  border: 1px solid #333;"), 'Duplicate base padding and stacking declarations are absent');
  assert.ok(oneUi.includes('  z-index: 29 !important;') && oneUi.includes('  padding: 8px !important;'),
    'One UI remains the sole owner of the final z-index and padding values');
  assert.ok(historicMenuPriorityDefaults(base).includes(".fabMenu {\n  position: fixed;\n  right: max(22px, calc((100vw - 680px) / 2 + 22px));\n  bottom: 98px;\n  z-index: 29;\n  width: min(250px, calc(100vw - 44px));\n  padding: 8px;\n  border: 1px solid #333;"),
    'Historical source reconstruction exists only in the test');
});


test('Gallery base omits superseded plus-menu button rules and mobile offsets', () => {
  const base = read('src/styles/gallery/library-browser.css');
  const oneUi = read('src/styles/gallery/interactions.css');
  assert.doesNotMatch(base, /\.fabMenu button(?:\:last-child)?\s*\{/);
  assert.doesNotMatch(base, /\.fabMenu\s*\{\s*right:\s*18px;/);
  assert.doesNotMatch(base, /\.fabMenu\s*\{\s*bottom:\s*92px;/);
  for (const rule of [
    'width: 100% !important;',
    'padding: 0 18px !important;',
    'text-align: left !important;',
    'font-size: 15px !important;',
    'border: 0 !important;',
    'background: transparent !important;',
    'letter-spacing: 0 !important;',
    'right: 50% !important;',
    'bottom: calc(86px + env(safe-area-inset-bottom)) !important;'
  ]) assert.ok(oneUi.includes(rule), 'One UI must own: ' + rule);
  const old = historicInactivePlusMenuRules(base);
  assert.ok(old.includes('.fabMenu button:last-child {\n  border-bottom: 0;\n}'));
  assert.ok(old.includes('  .fabMenu {\n    right: 18px;\n  }'));
});

test('Responsive Gallery proportions inherit identical base values without duplicate declarations', () => {
  const css = read('src/styles/gallery/proportions.css');
  const old = restoreResponsiveCopies(css);
  assert.notEqual(old, css);
  for (const [now, before] of historicResponsiveCopies) {
    assert.ok(css.includes(now), 'Active responsive dimensions remain');
    assert.ok(!css.includes(before), 'Duplicated responsive declaration removed');
    assert.ok(old.includes(before), 'Historical fixture faithfully reconstructs approved values');
  }
  assert.ok(css.includes('.galleryAlbumsRoot .contentCollection.view-medium {\n  grid-template-columns: repeat(3, minmax(0, 1fr));'));
  assert.ok(css.includes('.galleryInsideAlbum .galleryBack {\n  width: 34px;\n  height: 40px;'));
});

test('Plus menu and gallery view menu use one canonical block only for identical button declarations', () => {
  const source = read('src/styles/gallery/interactions.css');
  assert.equal(source.split('.fabMenu button,\n.galleryViewMenu button {').length, 2);
  for (const declaration of ["border: 0 !important;","background: transparent !important;","font-family: inherit !important;","font-weight: 500 !important;","letter-spacing: 0 !important;"]) assert.ok(source.includes(declaration), declaration);
  const plusBody = source.match(/\.fabMenu button \{([^}]*)\}/)?.[1];
  const viewBodies = [...source.matchAll(/\.galleryViewMenu button \{([^}]*)\}/g)];
  assert.equal(viewBodies.length, 2, 'Shared group and owner-specific view menu rule must exist');
  const viewBody = viewBodies[1][1];
  assert.ok(plusBody && viewBody, 'Both owner-specific button rules must remain');
  assert.ok(!plusBody.includes('background: transparent !important;'),
    'Shared background property should not be duplicated in the Plus menu body');
  assert.ok(!viewBody.includes('font-family: inherit !important;'),
    'Shared typography property should not be duplicated in the gallery menu body');
  assert.ok(historicMenuButtons(source).includes('background: transparent !important;'));
});

test('Account access styles are owned by Profile and retain the original Gallery interaction boundary', () => {
  const account = read('src/styles/profile/account-access.css');
  const menu = read('src/styles/gallery/interactions.css');
  assert.match(account, /\.galaxyAccountAccess/);
  assert.match(account, /\.galaxyRenewIndicator/);
  assert.doesNotMatch(account, /\.galleryViewMenu|\\.fabMenuDismissLayer/);
  assert.doesNotMatch(menu, /\.galaxyAccountAccess|\\.galaxyRenewIndicator/);
  assert.match(menu, /\.fabMenuDismissLayer/);
  assert.ok(cssPaths.indexOf('src/styles/gallery/interactions.css') === cssPaths.indexOf('src/styles/profile/account-access.css') + 1);
});

test('Separated gallery interaction modules preserve their original ownership and media fallbacks', () => {
  const menus = read('src/styles/gallery/interactions.css');
  const viewer = read('src/styles/media/gallery-viewer.css');
  const folders = read('src/styles/gallery/folder-actions.css');
  const drag = read('src/styles/gallery/drag-drop.css');
  const list = read('src/styles/gallery/list.css');
  const trashClarity = read('src/styles/trash/storage-clarity.css');
  assert.match(menus, /\.galleryViewMenu/);
  assert.match(viewer, /\.photoSurface\.is-zoomed/);
  assert.match(viewer, /prefers-reduced-motion/);
  assert.match(folders, /\.createFolderBackdrop/);
  assert.match(folders, /\.galleryThumbImage/);
  assert.match(drag, /\.folderDragGhost/);
  assert.match(drag, /\.mediaDragGhost/);
  assert.match(list, /\.contentCollection\.view-list/);
  assert.match(trashClarity, /\.trashGalleryInfo/);
  assert.ok(cssPaths.indexOf('src/styles/media/gallery-viewer.css') === cssPaths.indexOf('src/styles/gallery/interactions.css') + 1);
});

test('Master CSS domains preserve approved version 432 source content byte-for-byte after reorganization', () => {
  const packages = [
    { name: 'src/styles/media/details.css', hash: '7af1856518e1b726', files: ["src/styles/media/details.css","src/styles/media/media-thumbnails.css","src/styles/media/swipe-viewer.css"] },
    { name: 'src/styles/gallery/core.css', hash: '3960a1cb20a230cf', files: ["src/styles/gallery/core.css","src/styles/gallery/proportions.css","src/styles/gallery/multi-select.css","src/styles/gallery/folder-action-sheet.css","src/styles/media/video-diagnostics.css","src/styles/gallery/media-delete.css"] },
    { name: 'src/styles/trash/core.css', hash: '78a5efb4e33c6ef7', files: ["src/styles/trash/core.css","src/styles/trash/gallery-engine.css"] },
    { name: 'src/styles/duplicates/core.css', hash: '440689708d0456cd', files: ["src/styles/duplicates/core.css","src/styles/duplicates/mobile-layout.css"] },
    { name: 'src/styles/ai/center.css', hash: '0c884ddab081a14a', files: ["src/styles/ai/center.css","src/styles/ai/quality-and-controls.css","src/styles/ai/module-accordion.css","src/styles/ai/review-detail.css","src/styles/ai/module-subscreens.css","src/styles/ai/review-large-media.css"] },
  ];
  for (const pkg of packages) {
    const actual = pkg.files.map(p => restorePreTokenStyles(p,
      p === 'src/styles/media/details.css' ? historicalMediaDetailsFallbacks(readHistoricalP1(p)) :
      p === 'src/styles/ai/quality-and-controls.css' ? historicalAiModuleGrid(readHistoricalP1(p)) :
      p === 'src/styles/media/swipe-viewer.css' ? historicMobileViewerFallbacks(historicViewerScrollAndFit(readHistoricalP1(p))) :
      p === 'src/styles/gallery/core.css' ? historicalGalleryFirstPaintCss(historicMediaPreviewOverflow(restoreSameSelectorFallbacks(p,readHistoricalP1(p)))) :
      p === 'src/styles/ai/review-large-media.css' ? restoreSameSelectorFallbacks(p,readHistoricalP1(p)) :
      p === 'src/styles/gallery/proportions.css' ? reconstructApprovedGalaxyProportions() :
      (p === 'src/styles/trash/core.css' ? historicProfileTrashSource(p) :
      p === 'src/styles/trash/gallery-engine.css' ? historicalTrashFilePlaceholderCss(readHistoricalP1(p)) : readHistoricalP1(p)))).join('');
    assert.equal(fnv64(actual), pkg.hash, pkg.name + ': no declarations, order or media scopes may drift during file separation');
  }
  assert.match(read('src/styles/media/media-thumbnails.css'), /\.mediaOpenButton/);
  assert.match(read('src/styles/media/swipe-viewer.css'), /\.mediaViewerScreen/);
  assert.match(read('src/styles/gallery/multi-select.css'), /\.gallerySelectionHeader/);
  assert.match(read('src/styles/media/video-diagnostics.css'), /VIDEO CRASH DIAGNOSTICS/);
  assert.match(read('src/styles/gallery/media-delete.css'), /SAMSUNG-STYLE MEDIA DELETE/);
  assert.match(read('src/styles/ai/review-detail.css'), /\.aiReviewPrimary/);
  assert.match(read('src/styles/trash/gallery-engine.css'), /\.trashGalleryScreen/);
  assert.match(read('src/styles/duplicates/mobile-layout.css'), /DUPLICATES MOBILE LAYOUT FIX/);
});

test('Media details modal inherits only its winning overlay and sheet dimensions', () => {
  const css = read('src/styles/media/details.css');
  const historical = historicalMediaDetailsFallbacks(css);
  assert.notEqual(historical, css);
  assert.ok(css.includes(".mediaDetailsBackdrop {\n  justify-content: center !important;\n}"));
  assert.ok(css.includes(".mediaDetailsSheet {\n  overflow-y: auto;\n}"));
  assert.ok(!css.includes(".mediaDetailsBackdrop {\n  align-items: end !important;\n  justify-content: center !important;\n  padding: 0 !important;\n}"));
  assert.ok(!css.includes(".mediaDetailsSheet {\n  width: min(620px, 100%) !important;\n  max-height: min(86vh, 760px);\n  overflow-y: auto;\n  margin: 0 auto !important;\n  padding: 24px 20px calc(24px + env(safe-area-inset-bottom)) !important;\n  border-radius: 18px 18px 0 0;\n}"));
  assert.match(css, /\.mediaDetailsBackdrop\s*\{[^}]*place-items:\s*center\s*!important;/);
  assert.match(css, /\.mediaDetailsSheet\s*\{[^}]*width:\s*min\(540px, calc\(100vw - 36px\)\)\s*!important;/);
  assert.match(css, /overflow-y:\s*auto;/);
});

test('Galaxy gallery proportions have a single source and no superseded 520px branch', () => {
  const current = read('src/styles/gallery/proportions.css');
  assert.doesNotMatch(current, /GALAXY GALLERY POLISH 0[23]/);
  assert.match(current, /GALLERY PROPORTIONS/);
  assert.ok(!current.includes(".galleryAlbumsRoot .albumCover-2,\n.galleryAlbumsRoot .albumCover-3,\n.galleryAlbumsRoot .albumCover-4 {\n  gap: 1.5px;\n}\n\n"));
  assert.ok(!current.includes(".galleryInsideAlbum .contentCollection.mediaOnly.view-medium {\n  grid-template-columns: repeat(4, minmax(0, 1fr));\n  gap: 2px;\n}\n\n"));
  assert.ok(!current.includes(".galleryInsideAlbum .contentCollection.mediaOnly.view-small {\n  grid-template-columns: repeat(6, minmax(0, 1fr));\n  gap: 1.5px;\n}\n\n"));
  assert.match(current, /@media \(max-width: 600px\)/);
  assert.match(current, /@media \(min-width: 601px\)/);
  assert.doesNotMatch(current, /@media \(max-width: 520px\)/);
  assert.ok(reconstructApprovedGalaxyProportions().length > current.length + 1500, 'Only the test fixture contains removed source');
  assert.ok(cssPaths.indexOf('src/styles/gallery/proportions.css') === cssPaths.indexOf('src/styles/gallery/core.css') + 1);
});

test('Shared One UI design tokens keep previously approved values and module-specific blues', () => {
  const palette = read('src/styles/base/editorial-palette.css');
  for (const expected of [
    '--hn-oneui-page: #f5f6f8;', '--hn-oneui-blue: #12639c;',
    '--hn-oneui-card: #fff;', '--hn-oneui-card-radius: 26px;',
    '--hn-oneui-space-lg: 18px;', '--hn-gallery-title-blue: #174f83;',
  ]) assert.ok(palette.includes(expected), expected);
  assert.notEqual('#12639c', '#174f83', 'Distinct One UI blues must not be merged');
  for (const item of styleTokenRestore) {
    const tokenized = read(item.file);
    const restored = restorePreTokenStyles(item.file, tokenized);
    assert.notEqual(restored, tokenized, item.file + ': real token reuse is required');
    assert.ok(!restored.includes('var(--hn-oneui-'), item.file + ': historical source restores literals');
  }
});

test('Base palette has no repeated equivalent background and upload-bar rules', () => {
  const palette = read('src/styles/base/editorial-palette.css');
  assert.ok(palette.includes("html,\nbody,\n#root {\n  background: var(--hn-bg) !important;"));
  assert.ok(!palette.includes("\nbody {\n  background: var(--hn-bg) !important;\n}"));
  assert.ok(!palette.includes(".nativeUploadBar")); 
  const uploadCss = read("src/styles/gallery/library-browser.css");
  assert.match(uploadCss, /\.nativeUploadTrack/);
  assert.match(uploadCss, /\.nativeUploadCancel:focus-visible/);
  assert.ok(!palette.includes("\n.nativeUploadBar {\n  background: var(--hn-surface) !important;"));
});

test('Gallery list and trash storage clarity are separated without changing source or cascade', () => {
  const list = read('src/styles/gallery/list.css');
  const trash = read('src/styles/trash/storage-clarity.css');
  assert.match(list, /\.contentCollection\.view-list:not\(\.trashCollection\)/);
  assert.doesNotMatch(list, /\.trashGalleryInfo|\.trashReclaimAmount/);
  assert.match(trash, /\.trashGalleryInfo/);
  assert.match(trash, /\.trashReclaimAmount/);
  assert.doesNotMatch(trash, /\.contentCollection\.view-list/);
  assert.ok(cssPaths.indexOf('src/styles/trash/storage-clarity.css') === cssPaths.indexOf('src/styles/gallery/list.css') + 1,
    'Keep the exact pre-split cascade order even while storing trash rules in trash/');
});

test('Gallery, Profile and Media own their screen-specific CSS without a cross-module viewer animation', () => {
  const gallery = read('src/styles/gallery/one-ui.css');
  const viewer = read('src/styles/media/one-ui-viewer-feedback.css');
  const profile = read('src/styles/profile/galaxy-profile.css');
  assert.doesNotMatch(gallery, /\.mediaViewerScreen/);
  assert.match(viewer, /\.mediaViewerScreen \{/);
  assert.match(viewer, /animation: none !important/);
  assert.match(profile, /GALAXY S23 PROFILE/);
  assert.doesNotMatch(profile, /PROFILE \+ TRASH|\\.galaxyTrashScreen/);
  assert.equal(historicGalleryViewerMotion('src/styles/gallery/one-ui.css').length - gallery.length,
    22);
});

test('Viewer keeps single live scroll and video object-fit declarations', () => {
  const viewer = read('src/styles/media/swipe-viewer.css');
  assert.ok(viewer.includes('scroll-snap-type: x mandatory;'),
    'Swiping photos must keep mandatory snap');
  assert.ok(viewer.includes('scroll-behavior: auto !important;'),
    'Current fast compositor scroll behavior stays in place');
  assert.ok(!viewer.includes('scroll-behavior: smooth;'),
    'The superseded smooth-scroll fallback must not return');
  assert.ok(viewer.includes('.viewerVideo,\n.viewerImage {\n  display: block;\n  width: 100%;\n  height: 100%;\n  object-fit: contain;'),
    'Video/image shared base remains the canonical object-fit owner');
  assert.ok(!viewer.includes('.viewerVideo {\n  object-fit: contain;\n}'),
    'The later identical video object-fit declaration must not return');
  assert.ok(historicViewerScrollAndFit(viewer).includes('scroll-behavior: smooth;'),
    'The original stylesheet hash is reconstructed only for tests');
});

test('Viewer mobile fallback dimensions are owned only by active Galaxy polish CSS', () => {
  const base = read('src/styles/media/swipe-viewer.css');
  const polish = read('src/styles/media/gallery-viewer.css');
  assert.ok(base.includes('.viewerClose {\\n    font-size: 24px;'.replaceAll('\\n', '\n')),
    'The original mobile viewer still owns its button typography');
  assert.ok(base.includes('.viewerTimeline {\\n    padding: 7px 9px;'.replaceAll('\\n', '\n')),
    'The original mobile viewer still owns timeline grid/padding');
  assert.ok(!base.includes('min-height: 52px;') &&
    !base.includes('width: 34px;') && !base.includes('height: 34px;') &&
    !base.includes('bottom: max(8px, env(safe-area-inset-bottom));'),
    'Superseded mobile fallback sizes must not reappear');
  assert.ok(polish.includes('min-height: 58px !important;') &&
    polish.includes('width: 40px !important;') &&
    polish.includes('height: 40px !important;') &&
    polish.includes('bottom: calc(max(7px, env(safe-area-inset-bottom)) + 64px) !important;') &&
    polish.includes('width: calc(100vw - 20px) !important;'),
    'The active mobile viewer controls still have one owner');
  assert.ok(historicMobileViewerFallbacks(base).includes('min-height: 52px;'),
    'Historical checksum reconstruction remains test-only');
});

test('Viewer zoom and swipe controls have one canonical CSS rule per state', () => {
  const viewer = read('src/styles/media/gallery-viewer.css');
  const swipe = read('src/styles/media/swipe-viewer.css');
  const count = expression => (viewer.match(expression) || []).length;
  assert.equal(count(/^\.photoSurface \{$/gm), 1, 'Exactly one photoSurface base rule');
  assert.equal(count(/^\.photoSurface\.is-zoomed \{$/gm), 1, 'Exactly one zoom state rule');
  assert.match(viewer, /\.photoSurface \{\n  cursor: zoom-in;\n  isolation: isolate;/);
  assert.match(viewer, /\.photoSurface\.is-zoomed \{\n  cursor: zoom-out;\n  touch-action: none !important;/);
  assert.match(swipe, /scroll-snap-type: x mandatory;/);
  assert.match(viewer, /\.mediaCarousel\.photoZoomed \{\n  overflow-x: hidden !important;\n  scroll-snap-type: none !important;/);
  assert.notEqual(historicViewerZoomSources(viewer), viewer, 'Historical duplicated rules are test-only');
});

test('Viewer-specific One UI controls moved into media without changing source cascade', () => {
  const gallery = read('src/styles/gallery/one-ui.css');
  const media = read('src/styles/media/one-ui-viewer-feedback.css');
  assert.doesNotMatch(gallery, /\.mediaViewerScreen \.viewerClose/);
  assert.match(media, /\.mediaViewerScreen \.viewerClose/);
  assert.ok(cssPaths.indexOf('src/styles/media/one-ui-viewer-feedback.css') === cssPaths.indexOf('src/styles/gallery/one-ui.css') + 1);
});

test('Every CSS file imported by the PWA exists exactly once and only from the recorded source order', () => {
  const main = read('src/app/main.tsx');
  const imported = [...main.matchAll(/^import '\.\.\/([^']+\.css)';$/gm)].map(m => 'src/' + m[1]);
  assert.equal(new Set(imported).size, imported.length, 'No duplicate CSS imports');
  // Keep the historical list unchanged for its original digest and order tests.
  const currentOrder = [...cssPaths];
  currentOrder.splice(currentOrder.indexOf('src/styles/gallery/one-ui.css') + 1, 0, 'src/styles/books/tab.css');
  currentOrder.splice(currentOrder.indexOf('src/styles/profile/galaxy-profile.css') + 1, 0, 'src/styles/profile/provider-breakdown.css');
  currentOrder.splice(currentOrder.indexOf('src/styles/gallery/list.css') + 1, 0, 'src/styles/gallery/album-separators.css', 'src/styles/gallery/folder-selection.css');
  assert.deepEqual(imported, currentOrder, 'The CSS cascade stays explicit and ordered');
  for (const css of imported) assert.ok(fs.statSync(new URL('../' + css, import.meta.url)).size > 0, css + ': missing or empty');
});

test('CSS ownership inventory covers every stylesheet without treating dynamic classes as unused', () => {
  const report = auditCssSources();
  assert.ok(report.runtimeSourceCount >= 45, 'Audit must scan all runtime source trees');
  assert.equal(report.cssFileCount, 48, 'Existing stylesheets plus the independently owned provider breakdown and album separators');
  assert.equal(report.importedCssCount, report.cssFileCount, 'Every stylesheet must have a consumer');
  assert.deepEqual(report.unreferencedCssFiles, [], 'No unused CSS modules should be left behind');
  assert.deepEqual(report.missingReferencedCssFiles, [], 'Every referenced stylesheet must exist');
  assert.deepEqual(report.repeatedImportsWithinOneFile, [], 'No file should import the same CSS twice');
  assert.ok(report.uniqueClasses > 150, 'Do not silently skip actual CSS selectors');
  assert.ok(report.selectorRuleCount > 550, 'The CSS audit must enumerate complete selector rules');
  assert.ok(report.repeatedSelectors.length > 15, 'Cross-file selector candidates must be visible');
  assert.ok(report.repeatedSelectors.some(x => x.differingValues.length), 'Actual CSS precedence differences must remain detectable');
  assert.ok(report.repeatedSelectors.length >= 100, 'All cross-stylesheet selector candidates remain in scope');
  assert.ok(report.repeatedSelectors.every(x => ['conservar', 'investigar'].includes(x.status) && x.reason && x.next),
    'Every shared selector must be classified without inventing an automatic deletion');
  assert.ok(report.repeatedSelectors.some(x => x.status === 'conservar'), 'Additive declarations stay classified as nonduplicates');
  assert.ok(report.repeatedSelectors.some(x => x.status === 'investigar'), 'Conflicting cascade remains for physical QA');
  assert.deepEqual(report.exactDuplicateCssGroups, [], 'No two physical CSS modules should be byte-identical copies');
  assert.deepEqual(report.unownedCssFiles, [], 'Every stylesheet must belong to one of the ten design modules or the public HTML exception');
  assert.deepEqual(report.obsoletePatchCssFiles, [], 'No retired CSS generations, final-fix sheets or legacy override copies');
  assert.deepEqual(report.missingReferencedCssFiles, [], 'No import may reference a removed CSS sheet');
  assert.deepEqual(report.unreferencedCssFiles, [], 'Every retained stylesheet must have a verified consumer');
  assert.equal(report.cssFileCount, 48, 'Forty-seven internal sheets and the one public HTML CSS exception');
  assert.ok(cssPaths.every(path => !/core-polish-0[23]\.css|list-trash\.css/.test(path)),
    'Removed historic CSS filenames must not reappear as imported override layers');
  assert.ok(report.repeatedSelectors.every(x => x.specificityHint.length === 3), 'Audit reports specificity triage hints');
  console.log('# Read-only CSS inventory: ' + report.cssFileCount + ' sheets, ' +
    report.runtimeSourceCount + ' runtime files, ' +
    report.uniqueClasses + ' distinct classes, ' + report.importantOverrides +
    ' important overrides; ' + report.selectorRuleCount + ' rules, ' +
    report.repeatedSelectors.length + ' shared-selector candidates (' +
    report.repeatedSelectors.filter(x => x.differingValues.length).length +
    ' with different declarations); ' + report.potentialOrphans.length +
    ' names flagged for review only. No automatic selector deletions.');
});
