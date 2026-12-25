import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recall, remember } from '../web/memoria.js';

test('armazenamento bloqueado: não lança erro e devolve null', () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('bloqueado'); } });
  remember('tema', 'dark');
  assert.equal(recall('tema'), null);
});
