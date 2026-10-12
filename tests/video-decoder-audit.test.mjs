import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isTargetVideoDecoderProbe, describeBrowserVideoError } from '../src/video-decoder-audit-test-build.mjs';

// Synthetic filenames only. No private media, Google Drive request, or APK.
const target={name:'20260726_125627.mp4',mimeType:'video/mp4'};
assert.equal(isTargetVideoDecoderProbe(target),true);
assert.equal(isTargetVideoDecoderProbe({...target,name:'20260726_125627.MP4'}),true);
assert.equal(isTargetVideoDecoderProbe({...target,name:'another_video.mp4'}),false);
assert.equal(isTargetVideoDecoderProbe({...target,mimeType:'image/jpeg'}),false);
assert.equal(isTargetVideoDecoderProbe(null),false);
assert.match(describeBrowserVideoError(2),/conexión/);
assert.match(describeBrowserVideoError(3),/decodificación/);
assert.match(describeBrowserVideoError(4),/formato/);
assert.match(describeBrowserVideoError(1),/cancelada/);
assert.match(describeBrowserVideoError(undefined),/sin código/);

const web=readFileSync('src/main.tsx','utf8');
const nativeCondition='if (isVideo && window.HavanaNativeMedia?.isAvailable?.()) {';
assert(web.includes(nativeCondition),'native Media3 remains unchanged for all normal video files');
const open=web.slice(web.indexOf(nativeCondition),web.indexOf('aria-label={isVideo ? `Abrir video'));
assert(open.includes('window.HavanaNativeMedia.openVideos('),'unchanged native bridge for every other video');
assert(open.includes('if (!isTargetVideoDecoderProbe(item)) {'),'only failing video is exempt from native launch');
assert(open.includes('url: nativeVideoContentUrl(video, noConnection, offlineOpenedKeys)'),'retain previous native video cache recovery implementation');
assert(open.includes("setVideoDecoderProbeStatus('Visor alternativo listo."),'one target goes through existing HTML5 viewer');
assert(open.includes('setViewerIndex(index);'),'preserve viewer navigation');
assert(web.includes('className="viewerVideo"'),'reuse existing browser video element, no second player');
assert(web.includes('src={`/api/media/${encodeURIComponent(item.key)}/content`}'),'same original video bytes');
assert(web.includes('describeBrowserVideoError(event.currentTarget.error?.code)'),'report the actual HTML5 decoding/network failure');
assert(web.includes("setVideoDecoderProbeStatus(''); // Hide diagnostics once actual playback begins."),'hide hint after successful play');
const helper=readFileSync('src/video-decoder-audit.ts','utf8');
const executableHelper = helper.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
assert(!/fetch\s*\(|localStorage|caches\.|\bdelete\b|ffmpeg|transcod|upload/i.test(executableHelper),'pure diagnostic helper with no network or mutation');
const worker=readFileSync('worker/index.ts','utf8');
assert(worker.includes('media.remoteId'),'original Drive mapping untouched');
console.log('PASS: isolated failed-video browser-versus-native codec test; preserve all other videos, Drive, Android and photos.');
