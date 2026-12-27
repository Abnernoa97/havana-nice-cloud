// Browser-based, synthetic CSS cascade QA. No production login, private files,
// networking or backend calls: only source styles loaded in the original order.
// Chrome is preinstalled on the dedicated GitHub Actions ubuntu-24.04 runner.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const entry = readFileSync(join(root, 'src/app/main.tsx'), 'utf8');
const paths = [...entry.matchAll(/^import '\.\.\/([^']+\.css)';$/gm)].map(m => 'src/' + m[1]);
assert.equal(paths.length, 42, 'Original styles plus approved Books tab, provider breakdown and album separators');
assert.equal(paths.indexOf('src/styles/profile/provider-breakdown.css'),paths.indexOf('src/styles/profile/galaxy-profile.css')+1,'Provider breakdown keeps its isolated cascade slot');
assert.equal(paths.indexOf('src/styles/gallery/album-separators.css'),paths.indexOf('src/styles/gallery/list.css')+1,'Album separator keeps its isolated cascade slot');
assert.equal(new Set(paths).size, paths.length, 'No duplicate bootstrap CSS');
assert.equal(paths.indexOf('src/styles/books/tab.css'), paths.indexOf('src/styles/gallery/one-ui.css')+1, 'Books tab keeps its approved cascade slot');
const css = paths.map(path => readFileSync(join(root, path), 'utf8')).join('\n');
assert.doesNotMatch(css, /<\/style\s*>/i, 'Never embed closing HTML style elements in browser fixture');

const chromeCheck = spawnSync('bash', ['-lc', 'command -v google-chrome || command -v chromium || command -v chromium-browser'], { encoding: 'utf8' });
const chrome = process.env.CHROME_BIN || chromeCheck.stdout.trim().split('\n')[0];
assert.ok(chrome, 'Headless Chrome/Chromium must be installed for computed CSS QA');

const outputDir = join(root, 'artifacts/css-browser-qa');
if (process.env.HNC_CAPTURE_CSS_SCREENSHOTS === '1') mkdirSync(outputDir, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'havana-cloud-css-browser-'));

function sampleHTML() {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>${css}</style>
<style id="qa-fixture-style">html,body{margin:0} #css-audit-result{white-space:pre-wrap;font:12px monospace;position:relative;z-index:2000;background:#fff;color:#000;max-width:96vw;padding:8px} .mediaViewerScreen#qa-hidden-viewer{display:none} .qa-fixture{min-height:120vh}</style>
</head><body>
<div class="qa-fixture">
<div class="galleryAlbumsRoot">
  <header class="galleryHeader">
    <div class="galleryTitleRow"><h1>CSS QA · Gallery</h1></div>
    <div class="galleryHeaderActions"><button type="button">Views</button></div>
  </header>
  <div class="galleryViewMenu"><button type="button" id="qa-menu-button">Medium view</button></div>
  <div class="contentCollection view-large"><div class="mediaTile"><div class="mediaPreview">Gallery item</div></div></div>
  <div class="gallerySelectionHeader"><button type="button">Select</button></div>
</div>
<div class="galaxyProfileScreen"><div class="galaxyProfileContent">Profile</div></div>
<div class="trashGalleryScreen">Recycle bin</div>
<!-- Offscreen synthetic elements verify CSS ownership without covering gallery screenshots. -->
<div class="qa-extra-tests" aria-hidden="true" style="position:absolute;left:-10000px;top:-10000px;visibility:hidden;width:300px">
  <div class="bottomDock" id="qa-dock">Dock</div>
  <div class="contentTile" id="qa-preview-tile"><div class="mediaPreview" id="qa-content-preview"></div></div>
  <div class="folderPreview" id="qa-folder-preview"></div>
  <div class="contentCollection view-list" style="width:300px"><div class="contentTile" id="qa-list-item">List item</div></div>
  <div class="mediaCarousel"><div class="mediaViewerSlide"><div class="viewerMediaSurface">
    <div class="photoSurface" id="qa-photo-plain"><img class="viewerImage" alt=""></div>
    <div class="photoSurface is-zoomed" id="qa-photo-zoomed"><img class="viewerImage" alt=""></div>
    <video class="viewerVideo" id="qa-synthetic-video" muted playsinline preload="none"></video>
    <img class="viewerVideoPoster" id="qa-synthetic-poster" alt="">
  </div></div></div>
  <div class="mediaCarousel photoZoomed" id="qa-carousel-zoomed"></div>
  <div class="viewerTopBar"><button class="viewerClose" type="button">Close</button></div>
  <div class="viewerBottomBar"><button type="button" id="qa-viewer-back">Back</button></div>
  <div class="viewerTimeline"><input type="range" id="qa-viewer-timeline" value="50"></div>
  <div class="videoDiagnosticBackdrop"><div class="videoDiagnosticSheet" id="qa-video-diagnostic">Video details</div></div>
  <div class="mediaDetailsBackdrop"><section class="mediaDetailsSheet" id="qa-media-details-sheet">File details</section></div>

  <div class="fabMenu"><button type="button" id="qa-plus-menu-button">Add folder</button></div>
  <div class="trashGalleryInfo"><b>Photo</b><span>Size</span></div>
  <div class="trashReclaimAmount"><span>Available</span><strong>1 MB</strong></div>
  <div class="galaxyAccountAccess"><span class="ready">Connected</span><button type="button">Renew</button></div>
  <button type="button" class="galaxyAccountRenewAccess">Renew access</button>
  <div class="trashPermanentBackdrop"><div class="trashPermanentSheet">Delete?</div></div>
  <div class="hnOfflineCard"><div class="hnOfflineNumbers"><div><b>128</b><small>Photos</small></div></div></div>
  <div class="aiCenterScreen" style="position:static"><div class="aiOverviewCard">AI</div><div class="aiModuleActions" id="qa-ai-actions"><button class="aiModuleAnalyze" type="button">Analyze</button></div></div>
  <div class="gallerySearchBar"><svg id="qa-search-icon"></svg></div>
  <footer class="publicFooter" id="qa-public-footer"><a href="#qa-footer-first">Privacy</a><a href="#qa-footer-second">Terms</a></footer>
</div>
<div class="mediaViewerScreen" id="qa-hidden-viewer" aria-hidden="true">
  <button type="button" class="viewerClose">Close</button>
  <div class="viewerBottomBar"><button type="button">Back</button></div>
  <div class="viewerTimeline"><input type="range" value="50"></div>
</div>
<pre id="css-audit-result"></pre>
</div>
<script>
(() => {
  const query = selector => document.querySelector(selector);
  const cssValue = (selector, key) => getComputedStyle(query(selector))[key];
  // Contrast of computed opaque text/surface colors. This is a synthetic
  // accessibility baseline, NOT a blanket WCAG audit of all components.
  const contrastRatio = (foreground, background) => {
    const channels = value => {
      const match = value.match(/^rgba?\\(([^)]+)\\)$/);
      if (!match) throw new Error('Cannot parse computed color: ' + value);
      const parts = match[1].split(/[,\\s]+/).filter(Boolean).slice(0, 3).map(Number);
      if (parts.length !== 3 || parts.some(x => !Number.isFinite(x))) throw new Error('Invalid RGB: ' + value);
      return parts;
    };
    const luminance = value => {
      const channel = channels(value).map(v => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return channel[0] * 0.2126 + channel[1] * 0.7152 + channel[2] * 0.0722;
    };
    const a = luminance(foreground), b = luminance(background);
    return Number(((Math.max(a,b) + 0.05) / (Math.min(a,b) + 0.05)).toFixed(2));
  };
  // Narrow CSS viewport probes run inside fixed-size same-origin iframes so
  // Chrome's >=500px top-level window floor does not hide 360/390/414px cases.
  function responsiveIframeProbe(width, height) {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:absolute;left:-10000px;top:-10000px;border:0;width:' + width + 'px;height:' + height + 'px';
    frame.width = width;
    frame.height = height;
    document.body.appendChild(frame);
    const child = frame.contentDocument;
    const sourceCss = document.querySelector('style').textContent;
    child.open();
    child.write('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<style>' + sourceCss + '</style>' +
      '<div class="galleryAlbumsRoot"><header class="galleryHeader"><div class="galleryTitleRow"><h1>Albums</h1></div></header>' +
      '<div class="gallerySearchBar"><input value=""></div><div class="samsungAlbumTile"><div class="albumCover"></div></div></div>' +
      '<div class="galleryInsideAlbum"><header class="galleryHeader"></header>' +
      '<div class="contentCollection mediaOnly view-medium"></div><div class="contentCollection mediaOnly view-small"></div></div>');
    child.close();
    const view = frame.contentWindow;
    const get = (selector, property) => view.getComputedStyle(child.querySelector(selector))[property];
    const result = {
      width: view.innerWidth,
      height: view.innerHeight,
      landscape: view.matchMedia('(orientation: landscape)').matches,
      titleSize: get('.galleryAlbumsRoot .galleryTitleRow h1', 'fontSize'),
      albumCoverRadius: get('.galleryAlbumsRoot .samsungAlbumTile .albumCover', 'borderTopLeftRadius'),
      searchMargin: get('.galleryAlbumsRoot .gallerySearchBar', 'marginTop'),
      galleryHeaderPadding: get('.galleryAlbumsRoot .galleryHeader', 'paddingTop'),
      insideMediumGap: get('.galleryInsideAlbum .contentCollection.mediaOnly.view-medium', 'columnGap'),
      insidePadding: get('.galleryInsideAlbum', 'paddingLeft'),
    };
    frame.remove();
    return result;
  }
  const responsiveMatrix = [360, 390, 414, 500, 520, 521, 600, 601, 820, 1280]
    .map(width => responsiveIframeProbe(width, 850));
  responsiveMatrix.push(responsiveIframeProbe(850, 390));
  // Diagnostic only: force style calculation/layout for a realistic gallery
  // selection-state switch. Runner timing is NOT phone latency or a speed KPI.
  const styleRoot = query('.galleryAlbumsRoot');
  const styleStarted = performance.now();
  for (let i = 0; i < 24; i++) {
    styleRoot.classList.toggle('selectionMode', (i % 2) === 1);
    void styleRoot.offsetWidth;
    void getComputedStyle(query('.galleryViewMenu')).width;
  }
  styleRoot.classList.remove('selectionMode');
  const syntheticStyleAndLayoutMs = Number((performance.now() - styleStarted).toFixed(3));
  const output = {
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    narrow: matchMedia('(max-width: 520px)').matches,
    desktopTrash: matchMedia('(min-width: 601px)').matches,
    prefersReducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    menuWidth: cssValue('.galleryViewMenu', 'width'),
    menuBackground: cssValue('.galleryViewMenu', 'backgroundColor'),
    galleryMenuButtonWeight: cssValue('#qa-menu-button', 'fontWeight'),
    plusMenuButtonWeight: cssValue('#qa-plus-menu-button', 'fontWeight'),
    plusMenuButtonFontSize: cssValue('#qa-plus-menu-button', 'fontSize'),
    plusMenuZIndex: cssValue('.fabMenu', 'zIndex'),
    plusMenuPadding: cssValue('.fabMenu', 'paddingTop'),
    galleryMenuBorderWidth: cssValue('#qa-menu-button', 'borderTopWidth'),
    plusMenuBorderWidth: cssValue('#qa-plus-menu-button', 'borderTopWidth'),
    galleryMenuButtonBackground: cssValue('#qa-menu-button', 'backgroundColor'),
    plusMenuButtonBackground: cssValue('#qa-plus-menu-button', 'backgroundColor'),
    menuAnimation: cssValue('.galleryViewMenu', 'animationName'),
    viewerBackground: cssValue('.mediaViewerScreen', 'backgroundColor'),
    viewerAnimation: cssValue('.mediaViewerScreen', 'animationName'),
    carouselSnap: cssValue('.mediaCarousel', 'scrollSnapType'),
    carouselScrollBehavior: cssValue('.mediaCarousel', 'scrollBehavior'),
    zoomedCarouselSnap: cssValue('#qa-carousel-zoomed', 'scrollSnapType'),
    carouselTouchAction: cssValue('.mediaCarousel', 'touchAction'),
    photoCursor: cssValue('#qa-photo-plain', 'cursor'),
    zoomedPhotoCursor: cssValue('#qa-photo-zoomed', 'cursor'),
    photoTouchAction: cssValue('#qa-photo-plain', 'touchAction'),
    zoomedPhotoTouchAction: cssValue('#qa-photo-zoomed', 'touchAction'),
    viewerImageFit: cssValue('#qa-photo-plain .viewerImage', 'objectFit'),
    viewerOverlayPosition: cssValue('.viewerTopBar', 'position'),
    viewerOverlayZIndex: cssValue('.viewerTopBar', 'zIndex'),
    viewerTopBarMinHeight: cssValue('.viewerTopBar', 'minHeight'),
    viewerCloseWidth: cssValue('.viewerClose', 'width'),
    viewerCloseHeight: cssValue('.viewerClose', 'height'),
    viewerTimelineBottom: cssValue('.viewerTimeline', 'bottom'),
    viewerTimelineWidth: cssValue('.viewerTimeline', 'width'),
    videoObjectFit: cssValue('#qa-synthetic-video', 'objectFit'),
    videoDisplay: cssValue('#qa-synthetic-video', 'display'),
    videoBackface: cssValue('#qa-synthetic-video', 'backfaceVisibility'),
    videoPosterTransform: cssValue('#qa-synthetic-poster', 'transform'),
    viewerBackPosition: cssValue('.viewerBottomBar', 'position'),
    viewerTimelinePosition: cssValue('.viewerTimeline', 'position'),
    videoDiagnosticPosition: cssValue('.videoDiagnosticBackdrop', 'position'),
    videoDiagnosticRadius: cssValue('#qa-video-diagnostic', 'borderTopLeftRadius'),
    mediaDetailsOverflowY: cssValue('#qa-media-details-sheet', 'overflowY'),
    mediaDetailsRadius: cssValue('#qa-media-details-sheet', 'borderTopLeftRadius'),
    mediaDetailsPaddingTop: cssValue('#qa-media-details-sheet', 'paddingTop'),
    mediaDetailsBackdropDisplay: cssValue('.mediaDetailsBackdrop', 'display'),
    viewerFocusOutlineDeclared: document.querySelector('style').textContent.includes('.mediaViewerScreen .viewerClose:focus-visible'),
    galleryFocusOutlineDeclared: document.querySelector('style').textContent.includes('.galleryAlbumsRoot .galleryHeaderActions button:focus-visible'),
    profileForeground: cssValue('.galaxyProfileScreen', 'color'),
    profileBackground: cssValue('.galaxyProfileScreen', 'backgroundColor'),
    profileTextContrast: contrastRatio(cssValue('.galaxyProfileScreen', 'color'), cssValue('.galaxyProfileScreen', 'backgroundColor')),
    viewerCloseContrastOnBlack: contrastRatio(cssValue('.viewerClose', 'color'), cssValue('.mediaViewerScreen', 'backgroundColor')),
    profilePaddingTop: cssValue('.galaxyProfileScreen', 'paddingTop'),
    canonicalOneUiPage: getComputedStyle(query(':root')).getPropertyValue('--hn-oneui-page').trim(),
    canonicalOneUiBlue: getComputedStyle(query(':root')).getPropertyValue('--hn-oneui-blue').trim(),
    canonicalGalleryBlue: getComputedStyle(query(':root')).getPropertyValue('--hn-gallery-title-blue').trim(),
    dockZIndex: cssValue('#qa-dock', 'zIndex'),
    contentPreviewOverflow: cssValue('#qa-content-preview', 'overflow'),
    folderPreviewOverflow: cssValue('#qa-folder-preview', 'overflow'),
    gallerySearchIconWidth: cssValue('#qa-search-icon', 'width'),
    publicFooterJustify: cssValue('#qa-public-footer', 'justifyContent'),
    publicFooterDisplay: cssValue('#qa-public-footer', 'display'),
    publicFooterStartGap: (() => {
      const footer = query('#qa-public-footer');
      const style = getComputedStyle(footer);
      const first = footer.firstElementChild.getBoundingClientRect();
      return first.left - footer.getBoundingClientRect().left -
        parseFloat(style.borderLeftWidth) - parseFloat(style.paddingLeft);
    })(),
    publicFooterRemainingSpace: (() => {
      const footer = query('#qa-public-footer');
      const style = getComputedStyle(footer);
      return footer.getBoundingClientRect().right -
        footer.lastElementChild.getBoundingClientRect().right -
        parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
    })(),
    galleryListItemDisplay: cssValue('#qa-list-item', 'display'),
    trashInfoDisplay: cssValue('.trashGalleryInfo', 'display'),
    trashReclaimRadius: cssValue('.trashReclaimAmount', 'borderTopLeftRadius'),
    galaxyAccountAccessDisplay: cssValue('.galaxyAccountAccess', 'display'),
    galaxyAccountStatusColor: cssValue('.galaxyAccountAccess > span.ready', 'color'),
    galaxyRenewAccessDisplay: cssValue('.galaxyAccountRenewAccess', 'display'),
    trashPermanentPosition: cssValue('.trashPermanentBackdrop', 'position'),
    trashPermanentZIndex: cssValue('.trashPermanentBackdrop', 'zIndex'),
    trashPermanentRadius: cssValue('.trashPermanentSheet', 'borderTopLeftRadius'),
    offlineCardDisplay: cssValue('.hnOfflineCard', 'display'),
    offlineCardRadius: cssValue('.hnOfflineCard', 'borderTopLeftRadius'),
    aiModuleActionColumns: cssValue('#qa-ai-actions', 'gridTemplateColumns'),
    aiCardRadius: cssValue('.aiOverviewCard', 'borderTopLeftRadius'),
    aiCardBackground: cssValue('.aiOverviewCard', 'backgroundColor'),
    listColumns: cssValue('.contentCollection.view-large', 'gridTemplateColumns'),
    responsiveMatrix,
    syntheticStyleAndLayoutMs,
    cssRuleCount: document.styleSheets[0].cssRules.length
  };
  query('#css-audit-result').textContent = JSON.stringify(output);
})();
</script>
</body></html>`;
}

const visualFailures = [];
// Preserve every assertion, but report independent computed-style differences
// together across every viewport instead of failing on the first property.
const verify = {
  equal(...args) {
    try { assert.equal(...args); } catch (error) { visualFailures.push(String(error.message)); }
  },
  ok(...args) {
    try { assert.ok(...args); } catch (error) { visualFailures.push(String(error.message)); }
  },
};
function runChrome({ name, width, height, reduced }) {
  const htmlFile = join(tmp, name + '.html');
  writeFileSync(htmlFile, sampleHTML(), 'utf8');
  const profile = join(tmp, 'chrome-profile-' + name);
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-background-networking',
    '--no-first-run',
    '--no-default-browser-check',
    '--user-data-dir=' + profile,
    '--window-size=' + width + ',' + height,
    '--dump-dom',
    reduced ? '--force-prefers-reduced-motion' : '--force-prefers-no-reduced-motion',
    pathToFileURL(htmlFile).href
  ];
  // Headless Chrome can occasionally finish before --dump-dom reflects the
  // synchronous fixture. Retry once only when the DOM marker is missing;
  // never silently accept a failed rendering or skip a CSS assertion.
  let command, match;
  for (let attempt = 0; attempt < 2; attempt++) {
    const attemptArgs = attempt === 0 ? args : args.map(arg =>
      arg.startsWith('--user-data-dir=') ? arg + '-retry' : arg);
    command = spawnSync(chrome, attemptArgs, { encoding: 'utf8', timeout: 45000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(command.status, 0, name + ': Chrome rendering failed: ' + (command.stderr || '').slice(-1500) +
      (command.error ? String(command.error) : ''));
    match = command.stdout.match(/<pre id="css-audit-result">([^<]+)<\/pre>/);
    if (match) break;
  }
  assert.ok(match, name + ': computed CSS marker absent after one Chrome retry. DOM tail: ' +
    (command.stdout || '').slice(-2200) + ' stderr: ' + (command.stderr || '').slice(-500));
  const actual = JSON.parse(match[1]);
  verify.ok(actual.cssRuleCount > 120, name + ': real CSS rules were not parsed');
  verify.ok(Math.abs(actual.viewportWidth - width) < 60, name + ': unexpected viewport ' + actual.viewportWidth);
  verify.equal(actual.narrow, width <= 520, name + ': mobile breakpoint');
  verify.equal(actual.desktopTrash, width >= 601, name + ': trash breakpoint');
  verify.equal(actual.prefersReducedMotion, reduced, name + ': accessibility motion override');
  verify.equal(actual.menuWidth, width <= 520 ? '168px' : '174px', name + ': Galaxy menu responsive width');
  verify.equal(actual.menuBackground, 'rgb(255, 255, 255)', name + ': Galaxy menu background');
  verify.equal(actual.galleryMenuButtonWeight, '500', name + ': gallery view button font weight');
  verify.equal(actual.plusMenuButtonWeight, '500', name + ': plus menu button font weight');
  verify.equal(actual.plusMenuButtonFontSize, '15px', name + ': plus menu button font-size remains 15px at every breakpoint');
  verify.equal(actual.plusMenuZIndex, '29', name + ': plus menu keeps its existing stack layer');
  verify.equal(actual.plusMenuPadding, '8px', name + ': plus menu preserves One UI padding');
  verify.equal(actual.galleryMenuBorderWidth, '0px', name + ': gallery view button border');
  verify.equal(actual.plusMenuBorderWidth, '0px', name + ': plus menu button border');
  verify.equal(actual.galleryMenuButtonBackground, 'rgba(0, 0, 0, 0)', name + ': gallery view menu transparent button');
  verify.equal(actual.plusMenuButtonBackground, 'rgba(0, 0, 0, 0)', name + ': plus menu transparent button');
  verify.equal(actual.viewerBackground, 'rgb(0, 0, 0)', name + ': fullscreen viewer background');
  verify.equal(actual.viewerAnimation, reduced ? 'none' : 'hnViewerIn', name + ': viewer animation must honor reduced motion');
  verify.equal(actual.carouselSnap, 'x mandatory', name + ': native photo swipe snapping preserved');
  verify.equal(actual.carouselScrollBehavior, 'auto', name + ': original active smooth-scroll override remains auto');
  verify.equal(actual.zoomedCarouselSnap, 'none', name + ': scroll snapping disabled while zoomed');
  verify.equal(actual.carouselTouchAction, 'pan-x', name + ': horizontal swipe gesture preserved');
  verify.equal(actual.photoCursor, 'zoom-in', name + ': photo initial zoom cue');
  verify.equal(actual.zoomedPhotoCursor, 'zoom-out', name + ': zoom-out cue');
  verify.equal(actual.photoTouchAction, 'pan-x', name + ': unzoomed photo pans horizontally');
  verify.equal(actual.zoomedPhotoTouchAction, 'none', name + ': zoomed photo takes gestures');
  verify.equal(actual.viewerImageFit, 'contain', name + ': full image remains contained');
  verify.equal(actual.viewerOverlayPosition, 'fixed', name + ': viewer overlay remains fixed');
  verify.equal(actual.viewerOverlayZIndex, '144', name + ': viewer overlay remains above media');
  verify.equal(actual.viewerTopBarMinHeight, width <= 520 ? '58px' : '64px', name + ': Galaxy top bar responsive min-height');
  verify.equal(actual.viewerCloseWidth, width <= 520 ? '40px' : '42px', name + ': Galaxy close button width');
  verify.equal(actual.viewerCloseHeight, width <= 520 ? '40px' : '42px', name + ': Galaxy close button height');
  verify.equal(actual.viewerTimelineBottom, width <= 520 ? '71px' : '74px', name + ': video timeline safe bottom position');
  verify.equal(actual.viewerTimelineWidth, width <= 520 ? `${width - 20}px` : '620px', name + ': video timeline horizontal safe width');
  verify.equal(actual.videoObjectFit, 'contain', name + ': native-like web video fits without cropping');
  verify.equal(actual.videoDisplay, 'block', name + ': web video remains visible');
  verify.equal(actual.videoBackface, 'hidden', name + ': video compositor setting preserved');
  verify.equal(actual.videoPosterTransform, 'none', name + ': video poster does not create an extra texture layer');
  verify.equal(actual.viewerBackPosition, 'fixed', name + ': viewer return bar stays fixed');
  verify.equal(actual.viewerTimelinePosition, 'fixed', name + ': video timeline stays fixed');
  verify.equal(actual.videoDiagnosticPosition, 'fixed', name + ': video diagnostic overlay stays fixed');
  verify.equal(actual.videoDiagnosticRadius, width <= 600 ? '26px' : '28px', name + ': video diagnostic safe mobile radius');
  verify.equal(actual.mediaDetailsOverflowY, 'auto', name + ': media details retain scrolling');
  verify.equal(actual.mediaDetailsRadius, '18px', name + ': centered details sheet keeps radius');
  verify.equal(actual.mediaDetailsPaddingTop, '24px', name + ': file details still have visible top padding');
  verify.equal(actual.mediaDetailsBackdropDisplay, 'grid', name + ': details backdrop remains a modal grid');
  verify.equal(actual.viewerFocusOutlineDeclared, true, name + ': viewer keyboard focus style is present');
  verify.equal(actual.galleryFocusOutlineDeclared, true, name + ': gallery keyboard focus style is present');
  verify.ok(actual.profileForeground.startsWith('rgb('), name + ': foreground color is calculated');
  verify.equal(actual.profileBackground, 'rgb(245, 246, 248)', name + ': profile background');
  verify.ok(actual.profileTextContrast >= 7, name + ': profile base text maintains strong synthetic contrast');
  verify.ok(actual.viewerCloseContrastOnBlack >= 7, name + ': close icon remains legible on black viewer');
  verify.ok(Number.parseFloat(actual.profilePaddingTop) >= 14, name + ': top safe-area fallback');
  verify.equal(actual.canonicalOneUiPage, '#f5f6f8', name + ': One UI page color token');
  verify.equal(actual.canonicalOneUiBlue, '#12639c', name + ': Profile and AI blue');
  verify.equal(actual.canonicalGalleryBlue, '#174f83', name + ': distinct Gallery headline blue');
  verify.equal(actual.dockZIndex, '40', name + ': original dock stacking layer is preserved');
  verify.equal(actual.contentPreviewOverflow, 'hidden', name + ': gallery thumbnails keep their clipped media surface');
  verify.equal(actual.folderPreviewOverflow, 'hidden', name + ': album folder covers keep their clipped surface');
  verify.equal(actual.galleryListItemDisplay, 'grid', name + ': gallery list layout');
  verify.equal(actual.gallerySearchIconWidth, '22px', name + ': search icon final canonical width');
  // CSSOM serialization can differ by Chromium version. Check both the
  // start-alignment keyword and actual geometry with spare space available.
  verify.ok(['flex-start', 'flow-start', 'start'].includes(actual.publicFooterJustify),
    name + ': footer must align at the start, got ' + actual.publicFooterJustify);
  verify.equal(actual.publicFooterDisplay, 'flex', name + ': footer remains flex');
  verify.ok(Math.abs(actual.publicFooterStartGap) <= 1 && actual.publicFooterRemainingSpace > 10,
    name + ': footer links actually align at the left content edge with spare space');
  verify.equal(actual.trashInfoDisplay, 'grid', name + ': trash info layout');
  verify.equal(actual.trashReclaimRadius, '16px', name + ': separated trash storage clarity');
  verify.equal(actual.galaxyAccountAccessDisplay, 'flex', name + ': account status container remains flex');
  verify.equal(actual.galaxyAccountStatusColor, 'rgb(44, 122, 75)', name + ': connected account badge stays green');
  verify.equal(actual.galaxyRenewAccessDisplay, 'block', name + ': renewal action stays visible');
  verify.equal(actual.trashPermanentPosition, 'fixed', name + ': permanent-delete confirmation remains a fixed overlay');
  verify.equal(actual.trashPermanentZIndex, '151', name + ': permanent-delete dialog remains above the Trash viewer');
  verify.equal(actual.trashPermanentRadius, '28px', name + ': permanent-delete dialog keeps the Galaxy radius');
  verify.equal(actual.offlineCardDisplay, 'grid', name + ': Smart Offline Sync card');
  verify.equal(actual.offlineCardRadius, '20px', name + ': offline card shape');
  verify.equal(actual.aiCardRadius, width <= 520 ? '24px' : '26px', name + ': AI responsive card shape');
  verify.equal(actual.aiModuleActionColumns.split(' ').length, 1, name + ': AI module uses one single effective 1fr track');
  verify.equal(actual.aiCardBackground, 'rgb(255, 255, 255)', name + ': AI card surface');
  verify.ok(Number.isFinite(actual.syntheticStyleAndLayoutMs) && actual.syntheticStyleAndLayoutMs >= 0,
    name + ': measurable style/layout diagnostic with no performance claim');
  verify.equal(actual.responsiveMatrix.length, 11, name + ': all mobile and landscape breakpoints tested');
  for (const sample of actual.responsiveMatrix) {
    verify.ok([360,390,414,500,520,521,600,601,820,1280,850].includes(sample.width), name + ': exact iframe viewport');
    const mobile = sample.width <= 600;
    verify.equal(sample.titleSize, mobile ? '34px' : '36px', name + ': gallery headline at ' + sample.width);
    verify.equal(sample.albumCoverRadius, mobile ? '22px' : '21px', name + ': album cover at ' + sample.width);
    verify.equal(sample.searchMargin, mobile ? '14px' : '13px', name + ': search margin at ' + sample.width);
    verify.equal(sample.insideMediumGap, mobile ? '1.5px' : '2px', name + ': album interior gap at ' + sample.width);
    verify.equal(sample.insidePadding, mobile ? '2px' : '8px', name + ': interior padding at ' + sample.width);
    verify.equal(sample.galleryHeaderPadding, mobile ? '13px' : '14px', name + ': header safe-area fallback at ' + sample.width);
    if (sample.width === 850 && sample.height === 390) verify.ok(sample.landscape, name + ': landscape must be real');
  }
  if (reduced) verify.equal(actual.menuAnimation, 'none', name + ': menus must stop animating');
  console.log('# CSS BROWSER QA ' + name + ' ' + JSON.stringify(actual));

  if (process.env.HNC_CAPTURE_CSS_SCREENSHOTS === '1') {
    const screenshot = join(outputDir, name + '.png');
    const capture = spawnSync(chrome, [
      '--headless=new', '--disable-gpu', '--no-sandbox',
      '--disable-dev-shm-usage', '--disable-background-networking',
      '--no-first-run', '--no-default-browser-check',
      '--user-data-dir=' + join(tmp, 'screenshot-profile-' + name),
      '--window-size=' + width + ',' + height,
      '--screenshot=' + screenshot,
      reduced ? '--force-prefers-reduced-motion' : '--force-prefers-no-reduced-motion',
      pathToFileURL(htmlFile).href
    ], { encoding: 'utf8', timeout: 45000, maxBuffer: 512 * 1024 });
    assert.equal(capture.status, 0, name + ': synthetic screenshot capture failed');
    console.log('# Synthetic Chrome screenshot captured: ' + screenshot);
  }
}

try {
  for (const viewport of [
    { name: 'mobile-500', width: 500, height: 860, reduced: false },
    { name: 'tablet-820', width: 820, height: 920, reduced: false },
    { name: 'desktop-1280', width: 1280, height: 920, reduced: false },
    { name: 'reduced-motion-500', width: 500, height: 860, reduced: true },
  ]) {
    try { runChrome(viewport); }
    catch (error) { visualFailures.push(viewport.name + ': ' + String(error.message)); }
  }
  assert.deepEqual(visualFailures, [], 'Every visual assertion must pass in every viewport');
  console.log('# PASS: synthetic computed-CSS verification across 360/390/414/500/520/521/600/601/820/1280px, landscape, and reduced motion. No private content accessed.');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
