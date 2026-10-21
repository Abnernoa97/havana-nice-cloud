#!/usr/bin/env node
'use strict';

// Isolated Node/VM contract for the bundled nativePilot adapter.
// No browser/network/file mutations: mock DOM and native bridges only.
// Real-device visual behavior still requires separate Android tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(
  path.resolve(__dirname, '../android/app/src/nativePilot/assets/native_photo_hook.js'), 'utf8',
);
const origin = 'https://cloud.example.com';
const photoUrls = ['alpha', 'bravo', 'charlie'].map((name, i) =>
  origin + '/api/media/' + name + '/preview?v=' + (i + 1),
);
const uuid = '12345678-1234-1234-1234-123456789abc';

function harness() {
  const callbacks = new Map();
  const documentCallbacks = new Map();
  const logs = [];
  const nativeActions = [];
  const rafs = [];
  const timeouts = new Map();
  const observers = [];
  let timerSequence = 0;
  let viewerOpen = true;
  let hasModal = false;
  let clickCount = 0;

  function classList() {
    const entries = new Set();
    return {
      add: name => entries.add(name),
      remove: name => entries.delete(name),
      contains: name => entries.has(name),
      toggle(name, enabled) {
        if (enabled === undefined) enabled = !entries.has(name);
        if (enabled) entries.add(name);
        else entries.delete(name);
        return enabled;
      },
    };
  }
  const carousel = {
    clientWidth: 360,
    scrollWidth: 1080,
    scrollLeft: 0,
    classList: classList(),
    listeners: new Map(),
    addEventListener(name, fn) {
      this.listeners.set(name, fn);
    },
    removeEventListener(name) {
      this.listeners.delete(name);
    },
    getBoundingClientRect() {
      return { left: 0, width: 360 };
    },
    querySelectorAll(selector) {
      assert.equal(selector, '.mediaViewerSlide');
      return photos.map(photo => photo.slide);
    },
    scrollTo({left}) {
      this.scrollLeft = left;
      this.listeners.get('scroll')?.();
    },
  };
  const photos = photoUrls.map((url, index) => {
    const style = {
      visibility: '',
      removeProperty(key) {
        if (key === 'visibility') this.visibility = '';
      },
    };
    const image = {currentSrc:url,src:url,complete:true,naturalWidth:1600};
    const surface = {
      style,
      classList: classList(),
      querySelector(selector) {
        assert.equal(selector, 'img.viewerImageDisplay.is-ready');
        return image;
      },
      click() {
        clickCount++;
      },
    };
    const slide = {
      getBoundingClientRect() {
        return {left: index * carousel.clientWidth - carousel.scrollLeft, width: 360};
      },
      querySelector(selector) {
        if (selector === '.photoSurface') return surface;
        if (selector === '.photoSurface img.viewerImageDisplay.is-ready' ||
            selector === '.photoSurface img.viewerImageDisplay') return image;
        assert.fail('unknown slide selector: ' + selector);
      },
    };
    return {image,surface,slide};
  });
  const viewer = {
    querySelector(selector) {
      if (selector === '.mediaCarousel') return carousel;
      if (selector === '.viewerTopBar')
        return {getBoundingClientRect:()=>({bottom:70})};
      if (selector === '.viewerBottomBar')
        return {getBoundingClientRect:()=>({top:735})};
      return null;
    },
    querySelectorAll(selector) {
      assert.equal(selector, '.mediaViewerSlide');
      return photos.map(photo => photo.slide);
    },
    getBoundingClientRect() {
      return {top:0,bottom:800,height:800};
    },
  };
  const modal = {getBoundingClientRect:()=>({width:200,height:100})};
  const bridge = {
    isAvailable:()=>true,
    showPreview(...args) { nativeActions.push({name:'show',args}); },
    hidePreview(...args) { nativeActions.push({name:'hide',args}); },
    beginLogout(...args) { nativeActions.push({name:'logout',args}); },
  };
  const location = {href:origin+'/gallery',origin};
  const win = {
    HavanaNativePhotos:bridge,
    history:{state:{hnViewer:true}},
    location,
    addEventListener(name, listener) {
      if (!callbacks.has(name)) callbacks.set(name, []);
      callbacks.get(name).push(listener);
    },
    dispatchEvent(event) {
      (callbacks.get(event.type)||[]).forEach(fn=>fn(event));
    },
    requestAnimationFrame(fn) { rafs.push(fn); return rafs.length; },
  };
  win.top = win;

  class MockMutationObserver {
    constructor(cb) { this.cb=cb; observers.push(this); }
    observe() {}
    disconnect() {}
  }
  const doc = {
    body:{},
    hidden:false,
    querySelector(selector) {
      if (selector === '.mediaViewerScreen')
        return viewerOpen ? viewer : null;
      if (selector === '.mediaViewerScreen .mediaCarousel')
        return viewerOpen ? carousel : null;
      assert.fail('unknown document selector: ' + selector);
    },
    querySelectorAll(selector) {
      assert.equal(selector, '[aria-modal="true"]');
      return viewerOpen ? (hasModal ? [viewer,modal] : [viewer]) : [];
    },
    addEventListener(name, fn) {
      if (!documentCallbacks.has(name)) documentCallbacks.set(name, []);
      documentCallbacks.get(name).push(fn);
    },
    removeEventListener(name, fn) {
      documentCallbacks.set(name,
        (documentCallbacks.get(name)||[]).filter(entry=>entry!==fn));
    },
  };
  const context = {
    window:win, document:doc, location, MutationObserver:MockMutationObserver,
    URL, console:{info:(...args)=>logs.push(args.join(' '))},
    getComputedStyle:()=>({display:'block',visibility:'visible'}),
    requestAnimationFrame:fn=>win.requestAnimationFrame(fn),
    setTimeout(fn) {
      const id=++timerSequence;
      timeouts.set(id,fn);
      return id;
    },
    clearTimeout:id=>timeouts.delete(id),
  };
  vm.runInNewContext(source,context,{filename:'native_photo_hook.js'});
  const api = {
    win,carousel,photos,logs,nativeActions,
    flush() {
      let remaining=30;
      while (rafs.length) {
        assert.ok(remaining-- > 0, 'unexpected RAF loop');
        rafs.shift()();
      }
    },
    fire(type,detail={}) {
      win.dispatchEvent({type,detail});
    },
    receive() {
      assert.equal(typeof win.__hnNativePilotReceive,'function');
      win.__hnNativePilotReceive(uuid);
      api.flush();
    },
    setHidden(hidden) {
      doc.hidden = hidden;
      for (const listener of documentCallbacks.get('visibilitychange')||[]) {
        listener({type:'visibilitychange'});
      }
      api.flush();
    },
    changeIndex(index) {
      carousel.scrollTo({left:index*carousel.clientWidth});
      const tasks=[...timeouts.values()];
      timeouts.clear();
      tasks.forEach(fn=>fn());
      api.flush();
    },
    modal(visible) {
      hasModal=visible;
      // Last observer is the document-wide structure observer; notify
      // it just as the real React mount/unmount changes the DOM.
      observers.at(-1).cb();
      api.flush();
    },
    closeViewer() {
      viewerOpen=false;
      win.history.state={hnViewer:false};
      api.fire('popstate');
    },
    get clicks() { return clickCount; },
  };
  api.flush();
  return api;
}
function lastWindow(h) {
  const line=h.logs.filter(text=>text.startsWith('HN_NATIVE_PILOT::'+uuid+'::WINDOW::')).at(-1);
  assert.ok(line,'nativePilot did not publish its authorized window');
  return JSON.parse(line.split('::WINDOW::')[1]);
}
function ready(h,index,active=true,frameEpoch=lastWindow(h).frameEpoch) {
  h.fire('hn-native-photo-ready',{
    pilot:true,selected:photoUrls[index],active,frameEpoch,
  });
}

{
  const h=harness();
  assert.ok(h.nativeActions.some(x=>x.name==='show'),'legacy viewer should still work');
  h.receive();
  assert.equal(lastWindow(h).selected,photoUrls[0]);
  assert.equal(lastWindow(h).previous,null);
  assert.equal(lastWindow(h).next,photoUrls[1]);
  const firstEpoch = lastWindow(h).frameEpoch;
  assert.ok(Number.isSafeInteger(firstEpoch) && firstEpoch > 0);
  ready(h,0);
  assert.equal(h.photos[0].surface.style.visibility,'hidden');
  h.fire('hn-native-photo-tap',{pilot:true,selected:photoUrls[0],frameEpoch:firstEpoch});
  assert.equal(h.clicks,1,'pilot tap should keep React controls');
  h.fire('hn-native-photo-tap',{pilot:true,selected:photoUrls[2],frameEpoch:firstEpoch});
  assert.equal(h.clicks,1,'stale native tap must be ignored');
  h.fire('hn-native-photo-swipe',{pilot:true,selected:photoUrls[2],direction:1,frameEpoch:firstEpoch});
  assert.equal(h.carousel.scrollLeft,0,'stale swipe must be rejected');
  h.fire('hn-native-photo-swipe',{pilot:true,selected:photoUrls[0],direction:1,frameEpoch:firstEpoch});
  assert.equal(h.carousel.scrollLeft,360,'authorized native swipe should select next React slide');
  assert.equal(h.photos[0].surface.style.visibility,'','old WebView photo restored');
  h.flush();
  h.changeIndex(1);
  assert.equal(lastWindow(h).selected,photoUrls[1]);
  const secondEpoch = lastWindow(h).frameEpoch;
  assert.notEqual(secondEpoch,firstEpoch);
  ready(h,0,true,firstEpoch);
  assert.equal(h.photos[1].surface.style.visibility,'','stale ready cannot hide new photo');
  ready(h,1);
  assert.equal(h.photos[1].surface.style.visibility,'hidden');
  h.modal(true);
  assert.equal(h.photos[1].surface.style.visibility,'','modal restores native-covered photo');
  h.fire('hn-native-photo-tap',{pilot:true,selected:photoUrls[1],frameEpoch:secondEpoch});
  assert.equal(h.clicks,1,'modal blocks taps');
  h.fire('hn-native-photo-swipe',{pilot:true,selected:photoUrls[1],direction:1,frameEpoch:secondEpoch});
  assert.equal(h.carousel.scrollLeft,360,'modal blocks navigation');
}

{
  const h=harness();
  h.receive();
  const frameEpoch = lastWindow(h).frameEpoch;
  ready(h,0);
  h.fire('hn-native-photo-zoom',{pilot:true,selected:photoUrls[0],zoomed:true,frameEpoch});
  assert.equal(h.carousel.classList.contains('photoZoomed'),true);
  h.closeViewer();
  assert.equal(h.photos[0].surface.style.visibility,'','Back restores hidden WebView photo immediately');
  assert.equal(h.carousel.classList.contains('photoZoomed'),false,
    'pilot-owned zoom class is released on Back');
}

{
  const h=harness();
  h.receive();
  h.carousel.classList.add('photoZoomed'); // React owns this class already.
  const frameEpoch = lastWindow(h).frameEpoch;
  h.fire('hn-native-photo-zoom',{pilot:true,selected:photoUrls[0],zoomed:true,frameEpoch});
  h.closeViewer();
  assert.equal(h.carousel.classList.contains('photoZoomed'),true,
    'pilot must not remove React-owned zoom class');
}

{
  const h=harness();
  h.photos[0].surface.classList.add('is-zoomed');
  h.receive();
  assert.equal(h.logs.some(x=>x.includes('::WINDOW::')),false,
    'do not mount Canvas over existing React pinch-zoom');
  h.photos[0].surface.classList.remove('is-zoomed');
  h.photos[0].surface.classList.add('is-tap-animating');
  h.modal(false);
  assert.equal(h.logs.some(x=>x.includes('::WINDOW::')),false,
    'do not mount Canvas over ongoing React double-tap');
}
{
  // Closing and reopening EXACTLY the same photo must not accept the prior
  // opening's delayed native events, even if selected URL matches.
  const h=harness();
  h.receive();
  const previousEpoch = lastWindow(h).frameEpoch;
  ready(h,0);
  h.modal(true);
  h.modal(false);
  const currentEpoch = lastWindow(h).frameEpoch;
  assert.notEqual(currentEpoch,previousEpoch);
  ready(h,0,true,previousEpoch);
  assert.equal(h.photos[0].surface.style.visibility,'',
    'stale ready for the same URL must not hide the newly reopened photo');
  h.fire('hn-native-photo-swipe',{
    pilot:true,selected:photoUrls[0],frameEpoch:previousEpoch,direction:1,
  });
  assert.equal(h.carousel.scrollLeft,0,'stale previous-opening swipe rejected');
  h.fire('hn-native-photo-tap',{
    pilot:true,selected:photoUrls[0],frameEpoch:previousEpoch,
  });
  assert.equal(h.clicks,0,'stale previous-opening tap rejected');
  ready(h,0,true,currentEpoch);
  assert.equal(h.photos[0].surface.style.visibility,'hidden');
  h.fire('hn-native-photo-swipe',{
    pilot:true,selected:photoUrls[0],frameEpoch:currentEpoch,direction:1,
  });
  assert.equal(h.carousel.scrollLeft,360,'current opening swipe accepted');
}
{
  // A known neighboring slide can still have a pending WebView image
  // decode. The pilot should show CURRENT first and request the cached
  // neighbor independently, without waiting for is-ready/naturalWidth.
  const h=harness();
  h.photos[1].image.complete=false;
  h.photos[1].image.naturalWidth=0;
  h.receive();
  assert.equal(lastWindow(h).selected,photoUrls[0]);
  assert.equal(lastWindow(h).next,photoUrls[1],
    'known pending neighbor is admitted without WebView decode');
}
{
  // A virtualized/missing neighbor must NOT be treated as the last photo.
  // React retains the whole navigation instead of a native false edge.
  const h=harness();
  const original=h.photos[1].slide.querySelector;
  h.photos[1].slide.querySelector=function(selector) {
    if (selector === '.photoSurface img.viewerImageDisplay') return null;
    return original.call(this,selector);
  };
  h.receive();
  assert.equal(h.logs.some(x=>x.includes('::WINDOW::')),false,
    'a missing expected DOM neighbor must leave the legacy viewer active');
  assert.ok(h.nativeActions.filter(x=>x.name==='show').length>=2);
}
{
  // Do not trade the normal viewer for a foreign/invalid preview URL,
  // even if the adjacent HTML image appears complete.
  const h=harness();
  h.photos[1].image.currentSrc='https://invalid.example.net/api/media/x/preview?v=1';
  h.receive();
  assert.equal(h.logs.some(x=>x.includes('::WINDOW::')),false,
    'foreign neighbor does not enter private native cache');
}
{
  // Android onPause evicts private bitmaps, yet React can resume at exactly
  // the same preview URL/geometry. Never get stuck on a hidden/stale view:
  // release private pixels on pause and explicitly request a fresh admission
  // on resume, with a new epoch protecting the previous Activity session.
  const h=harness();
  h.receive();
  const firstEpoch=lastWindow(h).frameEpoch;
  ready(h,0);
  assert.equal(h.photos[0].surface.style.visibility,'hidden');
  const windowsBefore=h.logs.filter(x=>x.includes('::WINDOW::')).length;
  h.setHidden(true);
  assert.equal(h.photos[0].surface.style.visibility,'',
    'background restores WebView before Activity suspends native pixels');
  assert.equal(h.logs.filter(x=>x.includes('::WINDOW::')).length,windowsBefore,
    'background must never start native decoding');
  h.setHidden(false);
  const resumed=lastWindow(h);
  assert.equal(resumed.selected,photoUrls[0]);
  assert.notEqual(resumed.frameEpoch,firstEpoch,
    'same URL after resume must get fresh lease and private cache proof');
  assert.equal(h.logs.filter(x=>x.includes('::WINDOW::')).length,windowsBefore+1,
    'foreground resumes pilot even when URL and geometry are unchanged');
  ready(h,0,true,firstEpoch);
  assert.equal(h.photos[0].surface.style.visibility,'',
    'outstanding pre-pause callback is ignored after resume');
  ready(h,0,true,resumed.frameEpoch);
  assert.equal(h.photos[0].surface.style.visibility,'hidden');
}
{
  // Some Android Activity pauses do not toggle document.hidden. The native
  // lifecycle signal must re-arm authorization, not rely on visibilitychange.
  const h=harness();
  h.receive();
  const before=lastWindow(h).frameEpoch;
  ready(h,0);
  h.fire('hn-native-pilot-resume');
  h.flush();
  const after=lastWindow(h).frameEpoch;
  assert.notEqual(after,before,'Activity resume must invalidate old lease');
  assert.equal(h.photos[0].surface.style.visibility,'',
    'Activity resume restores original viewer while cache proof is checked');
  ready(h,0,true,before);
  assert.equal(h.photos[0].surface.style.visibility,'',
    'stale Activity lease cannot hide same WebView photo');
  ready(h,0,true,after);
  assert.equal(h.photos[0].surface.style.visibility,'hidden',
    'new Activity lease can re-enter Canvas after fresh cache proof');
}
{
  // A rotate/split-screen resize must immediately restore WebView pixels,
  // retire the old bitmap lease, and re-measure before showing the Canvas.
  const h=harness();
  h.receive();
  const originalEpoch=lastWindow(h).frameEpoch;
  ready(h,0,true,originalEpoch);
  assert.equal(h.photos[0].surface.style.visibility,'hidden');
  h.fire('hn-native-photo-zoom',{
    pilot:true,selected:photoUrls[0],frameEpoch:originalEpoch,zoomed:true,
  });
  assert.equal(h.carousel.classList.contains('photoZoomed'),true);
  h.fire('resize');
  assert.equal(h.photos[0].surface.style.visibility,'',
    'rotation immediately restores the React photo');
  assert.equal(h.carousel.classList.contains('photoZoomed'),false,
    'rotation removes only nativePilot zoom ownership');
  h.flush();
  const newEpoch=lastWindow(h).frameEpoch;
  assert.notEqual(newEpoch,originalEpoch,'resize requires a fresh preview lease');
  ready(h,0,true,originalEpoch);
  assert.equal(h.photos[0].surface.style.visibility,'',
    'old-size frame cannot hide the resized WebView');
  h.fire('hn-native-photo-swipe',{
    pilot:true,selected:photoUrls[0],frameEpoch:originalEpoch,direction:1,
  });
  assert.equal(h.carousel.scrollLeft,0,
    'late gesture from the old window size cannot move the carousel');
  ready(h,0,true,newEpoch);
  assert.equal(h.photos[0].surface.style.visibility,'hidden',
    'the current-sized authorized Canvas can become visible');
}
console.log('PASS: nativePilot adapter smoke tests: rotation/resize, Activity resume, visibility, current-first neighbors, fallback, stale gestures, modals, Back and zoom ownership.');
