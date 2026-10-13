import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const prod = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
const stage = JSON.parse(readFileSync(new URL('../wrangler.local-first-staging.jsonc', import.meta.url), 'utf8'));

test('staging worker has a distinct nonproduction name', () => {
  assert.notEqual(stage.name, prod.name);
  assert.match(stage.name, /staging/);
});

test('staging does not alias production via routes or extra namespace identifiers', () => {
  assert.equal(stage.routes, undefined);
  assert.equal(stage.route, undefined);
  assert.equal(stage.account_id, undefined);
  assert.equal(stage.env, undefined);
  assert.equal(stage.vars, undefined);
  assert.equal(stage.kv_namespaces, undefined);
  assert.equal(stage.d1_databases, undefined);
});

test('staging binds only its own declared Durable Object class', () => {
  assert.deepEqual(stage.durable_objects.bindings, [
    { name: 'GOOGLE_ACCOUNTS', class_name: 'GoogleAccountStore' },
  ]);
  assert.equal(stage.exports.GoogleAccountStore.storage, 'sqlite');
  assert.equal(stage.services, undefined);
  assert.equal(stage.durable_objects.bindings[0].script_name, undefined);
  assert.equal(stage.keep_vars, false);
});

test('stage configuration retains the same API routing and code entry without deployment', () => {
  assert.equal(stage.main, prod.main);
  assert.equal(stage.assets.directory, './dist/client');
  const { directory, ...stagingAssetOptions } = stage.assets;
  assert.deepEqual(stagingAssetOptions, prod.assets);
});
