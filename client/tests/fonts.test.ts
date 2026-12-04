import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
test('every local font stylesheet references a bundled WOFF2 artifact', () => {
  const directory = new URL('../public/fonts/', import.meta.url);
  const files = readdirSync(directory);
  assert.equal(files.filter((file) => file.endsWith('.woff2')).length, 16);
  for (const stylesheet of files.filter((file) => file.endsWith('.css'))) {
    const css = readFileSync(new URL(stylesheet, directory), 'utf8');
    for (const match of css.matchAll(/url\('\/fonts\/(.*?)'\)/g))
      assert.equal(readFileSync(new URL(match[1], directory)).subarray(0, 4).toString(), 'wOF2');
    assert.match(css, /U\+0400-045F/);
    assert.match(css, /U\+0000-00FF/);
  }
  assert.equal(files.filter((file) => file.endsWith('-OFL.txt')).length, 7);
});
test('the application has no external font requests', () => {
  for (const path of ['../src/styles.css', '../src/editorial.css', '../index.html'])
    assert.doesNotMatch(
      readFileSync(new URL(path, import.meta.url), 'utf8'),
      /fonts\.(googleapis|gstatic)\.com/,
    );
});
