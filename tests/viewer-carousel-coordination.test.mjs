import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  projectViewerWindow, viewerIndexAtScroll, createViewerCarouselScrollHandler,
} from '../src/viewer-carousel-coordination-test-build.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const item = key => ({key,name:key,mimeType:key.endsWith('v')?'video/mp4':'image/jpeg'});

test('viewer nine-slide overscan keeps original boundaries and null-index behavior', () => {
  assert.deepEqual(projectViewerWindow(null,null,100),{center:0,start:0,end:5});
  assert.deepEqual(projectViewerWindow(0,null,100),{center:0,start:0,end:5});
  assert.deepEqual(projectViewerWindow(5,null,100),{center:5,start:1,end:10});
  assert.deepEqual(projectViewerWindow(9,21,100),{center:21,start:17,end:26});
  assert.deepEqual(projectViewerWindow(99,null,100),{center:99,start:95,end:100});
  assert.deepEqual(projectViewerWindow(null,17,0),{center:0,start:0,end:0});
});

test('viewer scroll index uses the exact original rounding and clamp', () => {
  assert.equal(viewerIndexAtScroll(0,300,12),0);
  assert.equal(viewerIndexAtScroll(149,300,12),0);
  assert.equal(viewerIndexAtScroll(150,300,12),1);
  assert.equal(viewerIndexAtScroll(10_000,300,12),11);
  assert.equal(viewerIndexAtScroll(-100,300,12),0);
  assert.equal(viewerIndexAtScroll(100,300,0),0);
});

test('viewer preserves 90ms debounce, live final scroll, video pause and state reset', () => {
  const prior=globalThis.window;
  const timers=new Map(); let timerId=0;
  const cleared=[],writes=[],activeVideo={currentTime:7,pause(){writes.push('pause')}},
    targetVideo={currentTime:11,pause(){writes.push('target-pause')}};
  const ref=x=>({current:x});
  const videoRefs=ref({av:activeVideo,bv:targetVideo});
  const scrollTimer=ref(null), settled=ref(0), needsPosition=ref(false);
  const windowAnchor=[], indexes=[], playing=[], times=[], durations=[], controls=[], zoom=[];
  try {
    globalThis.window={
      setTimeout(fn,ms){assert.equal(ms,90);const id=++timerId;timers.set(id,fn);return id},
      clearTimeout(id){cleared.push(id);timers.delete(id)},
    };
    const media=[item('photo0'),item('av'),item('bv'),item('photo3')];
    const handler=createViewerCarouselScrollHandler({
      visibleMedia:media,videoDurations:{av:44,bv:120},viewerWindowCenter:0,
      viewerNeedsPositionRef:needsPosition,viewerScrollTimerRef:scrollTimer,
      viewerSettledIndexRef:settled,viewerVideoRefs:videoRefs,
      setViewerWindowAnchor:value=>windowAnchor.push(value),
      setViewerIndex:value=>indexes.push(value),
      setViewerPlaying:value=>playing.push(value),
      setViewerTime:value=>times.push(value),
      setViewerDuration:value=>durations.push(value),
      setViewerControlsVisible:value=>controls.push(value),
      setViewerPhotoZoom:value=>zoom.push(value),
      onSwipe:()=>writes.push('swipe'),
    });
    const carousel={clientWidth:300,scrollLeft:600};
    handler({currentTarget:carousel});
    assert.deepEqual(windowAnchor,[2]);
    assert.equal(timers.size,1);
    // A rapid next swipe cancels the first timer and reads the NEW final position.
    carousel.scrollLeft=900;
    handler({currentTarget:carousel});
    assert.deepEqual(windowAnchor,[2,3]);
    assert.deepEqual(cleared,[1]);
    assert.equal(timers.size,1);
    const fire=timers.get(2); assert.equal(typeof fire,'function');
    fire();
    assert.deepEqual(indexes,[3]);
    assert.deepEqual(writes,['pause','target-pause','swipe']);
    assert.equal(activeVideo.currentTime,0);
    assert.equal(targetVideo.currentTime,0);
    assert.deepEqual(playing,[false]);
    assert.deepEqual(times,[0]);
    assert.deepEqual(durations,[0]);
    assert.deepEqual(controls,[true]);
    assert.deepEqual(zoom,[1]);
    assert.equal(settled.current,3);
    // A repeated settled event must not re-pause videos or re-count a swipe.
    handler({currentTarget:carousel});
    timers.get(3)();
    assert.deepEqual(indexes,[3]);
    assert.deepEqual(writes,['pause','target-pause','swipe']);
  } finally {
    globalThis.window=prior;
  }
});

test('viewer keeps original guards for positioning and zero-width carousel', () => {
  const prior=globalThis.window;
  const timers=[]; const noop=()=>undefined, ref=x=>({current:x});
  try {
    globalThis.window={setTimeout(fn){timers.push(fn);return timers.length},clearTimeout:noop};
    const needsPosition=ref(true),scrollTimer=ref(null);
    const handler=createViewerCarouselScrollHandler({
      visibleMedia:[item('0')],videoDurations:{},viewerWindowCenter:0,
      viewerNeedsPositionRef:needsPosition,viewerScrollTimerRef:scrollTimer,
      viewerSettledIndexRef:ref(0),viewerVideoRefs:ref({}),
      setViewerWindowAnchor:noop,setViewerIndex:noop,setViewerPlaying:noop,
      setViewerTime:noop,setViewerDuration:noop,setViewerControlsVisible:noop,
      setViewerPhotoZoom:noop,onSwipe:noop,
    });
    handler({currentTarget:{clientWidth:0,scrollLeft:0}});
    handler({currentTarget:{clientWidth:300,scrollLeft:0}});
    assert.equal(timers.length,0);
    needsPosition.current=false;
    handler({currentTarget:{clientWidth:300,scrollLeft:0}});
    assert.equal(timers.length,1);
    assert.equal(scrollTimer.current,1);
  } finally {
    globalThis.window=prior;
  }
});

test('App delegates scroll but retains the single viewer and native/OPFS policies', () => {
  const app=readAppImplementation();
  const module=read('src/features/viewer/carousel-coordination.ts');
  assert.match(app,/createViewerCarouselScrollHandler\(\{/);
  assert.match(app,/projectViewerWindow\(viewerIndex, viewerWindowAnchor, visibleMedia\.length\)/);
  assert.match(app,/onScroll=\{handleViewerCarouselScroll\}/);
  assert.match(app,/onSwipe: \(\) => recordDiagnosticAction\('viewerSwipe'\)/);
  assert.doesNotMatch(app,/function handleViewerCarouselScroll\(/);
  assert.match(module,/viewerScrollTimerRef\.current = window\.setTimeout/);
  assert.match(module,/\}, 90\)/);
  assert.equal((module.match(/window\.setTimeout\(/g)??[]).length,1);
  for (const forbidden of ['indexedDB','caches.open','localStorage','fetch(', 'findPlayableOpfsVideo']) {
    assert.equal(module.includes(forbidden),false, 'viewer coordinator must not handle '+forbidden);
  }
  assert.match(app,/window\.HavanaNativeMedia\.openVideos\(/);
  assert.match(app,/findPlayableOpfsVideo\(item\.key,item\.key\.startsWith\('drime:'\)\?videoSourceProof\(item\):undefined\)/);
  assert.match(app,/useOpfsGalleryPlayback\(\s*viewerMedia\?\.mimeType\.startsWith\('video\/'\) \? viewerMedia : null,/);
});


test('P4 settled timer cannot move a repositioning, hidden or empty carousel',()=>{
 const prior=globalThis.window,ref=current=>({current}),noop=()=>{};
 try{
  let fn;globalThis.window={setTimeout(cb){fn=cb;return 7},clearTimeout:noop};
  const media=Array.from({length:400},(_,i)=>item(String(i))),needs=ref(false),timer=ref(null),settled=ref(0),indexes=[];
  const handler=createViewerCarouselScrollHandler({visibleMedia:media,videoDurations:{},viewerWindowCenter:0,viewerNeedsPositionRef:needs,viewerScrollTimerRef:timer,viewerSettledIndexRef:settled,viewerVideoRefs:ref({}),setViewerWindowAnchor:noop,setViewerIndex:x=>indexes.push(x),setViewerPlaying:noop,setViewerTime:noop,setViewerDuration:noop,setViewerControlsVisible:noop,setViewerPhotoZoom:noop,onSwipe:noop});
  const carousel={clientWidth:300,scrollLeft:300};
  handler({currentTarget:carousel});needs.current=true;fn();assert.equal(timer.current,null);assert.deepEqual(indexes,[]);
  needs.current=false;handler({currentTarget:carousel});carousel.clientWidth=0;fn();assert.deepEqual(indexes,[]);assert.equal(timer.current,null);
  carousel.clientWidth=300;handler({currentTarget:carousel});carousel.scrollLeft=399*300;fn();assert.deepEqual(indexes,[399]);assert.equal(timer.current,null);
  assert.deepEqual(projectViewerWindow(399,399,400),{center:399,start:395,end:400});
  media.length=0;fn=undefined;handler({currentTarget:carousel});assert.equal(fn,undefined);
 }finally{globalThis.window=prior;}
});
