import { readAppImplementation } from './helpers/app-source.mjs';
import { readWorkerImplementation } from './helpers/worker-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  isIncidentVideo, shouldProbeWithExistingWebViewer, describeWebVideoError
} from '../src/video-web-probe-test-build.mjs';

const target={name:'20260726_125627.mp4',mimeType:'video/mp4'};
assert.equal(isIncidentVideo(target),true);
assert.equal(shouldProbeWithExistingWebViewer(target,true),true);
assert.equal(shouldProbeWithExistingWebViewer(target,false),false);
for(const item of [
  {name:'another.mp4',mimeType:'video/mp4'},
  {name:'20260726_125627.mov',mimeType:'video/quicktime'},
  {name:'20260726_125627.mp4',mimeType:'image/jpeg'},
  {name:'20260726_125627.mp4.bak',mimeType:'video/mp4'},
])assert.equal(shouldProbeWithExistingWebViewer(item,true),false);
assert.match(describeWebVideoError(2,3,0),/red/);
assert.match(describeWebVideoError(3,2,1),/decodificación/);
assert.match(describeWebVideoError(4,3,0),/formato/);
assert.match(describeWebVideoError(1,1,0),/interrumpida/);
assert.match(describeWebVideoError(null,0,0),/no identificado/);

const web=readAppImplementation();
const carousel=readFileSync('src/features/viewer/ViewerMediaCarousel.tsx','utf8');
const native=readFileSync('android/app/src/main/java/com/havananice/cloud/video/NativeVideoActivity.kt','utf8');
const serviceWorker=readFileSync('public/sw.js','utf8');
const worker=readWorkerImplementation();

const start=web.indexOf('if (isVideo && window.HavanaNativeMedia?.isAvailable?.() &&');
const end=web.indexOf('const index = visibleMedia.findIndex',start);
assert(start>0 && end>start,'single-video native bypass must be in the gallery tap handler');
const nativeRoute=web.slice(start,end);
assert(nativeRoute.includes('!shouldProbeWithExistingWebViewer(item, true)'));
assert(nativeRoute.includes('window.HavanaNativeMedia.openVideos('),'all other videos retain existing native player');
assert(carousel.includes('src={activeVideoSrc}') &&
       carousel.includes('localVideo?.url || originalMediaContentUrl(item,navigator.onLine!==false)'),
  'original web stream remains default; offline playback switches to validated local OPFS copy only');
assert(web.includes('describeWebVideoError(video.error?.code, video.networkState, video.readyState)'),
  'web probe must classify decode, network and unsupported-source failures');
assert(carousel.includes('onPlaying={() => { if (isActive) onVideoPlaying(item); }}'),'only first frame playback success is reported');
assert(web.includes("isIncidentVideo(item) && window.HavanaNativeMedia?.isAvailable?.()"),'only diagnosed video shows probe');
assert(worker.includes('const mediaContentMatch = url.pathname.match(/^\\/api\\/media\\/([^/]+)\\/content$/);'),
  'existing Google Drive original content endpoint is unchanged');
assert(native.includes('NativeVideoPlayerFactory.buildPlayer(this, mediaSourceFactory,'),'Android Media3 remains native');
assert(serviceWorker.includes('Never cache /api/auth, /api/bootstrap, originals or video streams.'));
console.log('PASS: isolated original-video web playback diagnostic, no native APK replacement, no Drive original changes.');
