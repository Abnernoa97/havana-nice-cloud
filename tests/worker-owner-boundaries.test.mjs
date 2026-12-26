import test from 'node:test';
import { assertWorkerOwnership } from './helpers/worker-source.mjs';
test('Worker dispatch remains authenticated and all durable RPC methods retain their explicit owners',assertWorkerOwnership);
