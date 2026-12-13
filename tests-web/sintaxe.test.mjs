import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

// Um erro de sintaxe em qualquer .js da web deixa o site em branco.
test('todo .js da web tem sintaxe válida', () => {
  for (const dir of ['web', 'web/i18n']) {
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.js'))) {
      assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', `${dir}/${f}`], { stdio: 'pipe' }), `${dir}/${f}`);
    }
  }
});
