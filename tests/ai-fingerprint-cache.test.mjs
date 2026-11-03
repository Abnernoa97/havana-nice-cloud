import test from 'node:test';
import assert from 'node:assert/strict';
import { loadAiVisualCache, saveAiVisualCache } from '../src/ai-fingerprint-cache-test-build.mjs';

test('AI fingerprint cache keeps its existing key, coalescing and pagehide behavior', () => {
  const key = 'hn_ai_visual_fingerprints_v1';
  const storage = new Map();
  const listeners = new Map();
  const idleJobs = [];
  const timerJobs = [];
  const previousWindow = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: (name) => storage.get(name) ?? null,
      setItem: (name, value) => storage.set(name, value),
    },
    addEventListener: (name, fn) => listeners.set(name, fn),
    requestIdleCallback: (fn, options) => {
      assert.deepEqual(options, { timeout: 2500 });
      idleJobs.push(fn);
      return idleJobs.length;
    },
    setTimeout: (fn, delay) => {
      timerJobs.push({ fn, delay });
      return timerJobs.length;
    },
  };
  try {
    assert.deepEqual(loadAiVisualCache(), {});
    const first = { one: { key: 'one', size: 5, mimeType: 'image/jpeg', hash: '1234', analyzedAt: 'now' } };
    storage.set(key, JSON.stringify(first));
    assert.deepEqual(loadAiVisualCache(), first);
    storage.set(key, '{invalid');
    assert.deepEqual(loadAiVisualCache(), {});

    saveAiVisualCache(first);
    const latest = { two: { key: 'two', size: 6, mimeType: 'image/jpeg', hash: 'abcd', analyzedAt: 'now' } };
    saveAiVisualCache(latest);
    assert.equal(idleJobs.length, 1, 'only one pending idle write');
    assert.equal(listeners.size, 1, 'register pagehide once');
    idleJobs[0]();
    assert.deepEqual(JSON.parse(storage.get(key)), latest, 'latest scan wins');

    const onExit = { three: { key: 'three', size: 8, mimeType: 'image/png', hash: 'ef01', analyzedAt: 'later' } };
    saveAiVisualCache(onExit);
    listeners.get('pagehide')();
    assert.deepEqual(JSON.parse(storage.get(key)), onExit, 'pending scan survives pagehide');

    delete globalThis.window.requestIdleCallback;
    saveAiVisualCache(first);
    assert.equal(timerJobs.at(-1).delay, 400, 'legacy WebView fallback unchanged');
    timerJobs.at(-1).fn();
    assert.deepEqual(JSON.parse(storage.get(key)), first);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
