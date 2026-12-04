import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHashtagInput, completeHashtagInput } from '../../shared/hashtags.ts';

test('pasting hashtags separates hash prefixes, commas and lines without duplicate topics', () => {
  assert.deepEqual(parseHashtagInput('#этика #ЭТИКА, #свобода\nсмысл жизни'), [
    'этика',
    'свобода',
    'смысл_жизни',
  ]);
});

test('pending input merges with selected tags using Unicode case and legacy topic names', () => {
  assert.deepEqual(parseHashtagInput('#ЛЮДИ #город', ['Люди', 'Город']), ['Люди', 'Город']);
});

test('empty hashtag markers are rejected instead of being silently dropped on publication', () => {
  assert.throws(() => parseHashtagInput('###'));
  assert.throws(() => parseHashtagInput('#этика!'));
  assert.throws(() => parseHashtagInput('a'.repeat(41)));
});

test('tag limit applies after deduplication and accepts a final unconfirmed tag', () => {
  const selected = Array.from({ length: 10 }, (_, i) => `тема${i}`);
  assert.deepEqual(parseHashtagInput('#ТЕМА0', selected), selected);
  assert.throws(() => parseHashtagInput('#новая', selected));
  assert.deepEqual(parseHashtagInput(' #этика '), ['этика']);
});

test('choosing a suggestion completes only the final input tag and preserves earlier entries', () => {
  assert.deepEqual(completeHashtagInput('#этика #соз', 'сознание', ['свобода']), [
    'свобода',
    'этика',
    'сознание',
  ]);
  assert.deepEqual(completeHashtagInput('город, #соз', 'сознание'), ['город', 'сознание']);
});
