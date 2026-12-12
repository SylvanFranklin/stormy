import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compile } from 'svelte/compiler';

test('settings state runes do not subscribe to the room state as a store', () => {
  const source=readFileSync(new URL('../src/SettingsPanel.svelte',import.meta.url),'utf8');
  const {js}=compile(source,{generate:'client'});
  assert.doesNotMatch(js.code,/\$\.store_get\(/);
});
