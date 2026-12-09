import { test } from 'node:test';
import assert from 'node:assert/strict';
import { icon, tile } from '../js/ui/icons.js';

test('icon returns a hidden svg with the requested size and colour', () => {
  const s = icon('house', 20, '#fff');
  assert.match(s, /^<svg aria-hidden="true" width="20" height="20"/);
  assert.match(s, /fill="#fff"/);
  assert.match(s, /<path/);
});
test('every icon the app uses exists', () => {
  for (const n of ['house', 'vault', 'scan', 'trend-up', 'tag', 'caret-left', 'caret-right', 'robot', 'magnifying-glass', 'gear', 'sparkle', 'pencil-simple', 'package']) assert.match(icon(n), /<path/, n);
});
test('tile wraps an icon in an accent tile', () => {
  assert.match(tile('package', 'sky'), /class="tile sky"/);
});
