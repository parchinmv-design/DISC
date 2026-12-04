import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  normalizeAppearance,
  scale,
  fontWeight,
  appearanceCache,
  AppearanceSession,
} from '../src/appearance.ts';
import { defaultAppearance } from '../../shared/settings.ts';

test('corrupt or future cached preferences fall back, round integers and clamp ranges', () => {
  assert.deepEqual(normalizeAppearance(null), defaultAppearance);
  assert.deepEqual(
    normalizeAppearance({
      theme: 'unknown',
      font: 'unknown',
      weight: Infinity,
      textSize: 500,
      headingSize: -101,
      interfaceSize: 2.6,
    }),
    { ...defaultAppearance, textSize: 100, headingSize: -100, interfaceSize: 3 },
  );
});
test('independent scales preserve zero and reach exact asymmetric endpoints', () => {
  for (const [min, max] of [
    [0.85, 1.4],
    [0.85, 1.3],
    [0.9, 1.2],
  ]) {
    assert.equal(scale(0, min, max), 1);
    assert.equal(scale(-100, min, max), min);
    assert.equal(scale(100, min, max), max);
  }
  assert.equal(fontWeight(400, -100), 300);
  assert.equal(fontWeight(600, 100), 700);
  assert.equal(fontWeight(400, 50), 500);
});
test('background patterns normalize old records, reject unknown values and survive the account cache', () => {
  assert.equal(normalizeAppearance({ theme: 'forest' }).pattern, 'none');
  assert.equal(normalizeAppearance({ pattern: 'external-url' }).pattern, 'none');
  for (const pattern of ['none', 'dots', 'grid', 'diagonal', 'orbits', 'waves'])
    assert.equal(normalizeAppearance({ pattern }).pattern, pattern);
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
  appearanceCache.write(storage, 1, normalizeAppearance({ pattern: 'waves' }));
  assert.equal(appearanceCache.read(storage, 1).pattern, 'waves');
  assert.equal(appearanceCache.read(storage, 2).pattern, 'none');
});
test('cache stores appearance only and never shares another account preferences', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => {
      values.set(k, v);
    },
    removeItem: (k: string) => {
      values.delete(k);
    },
  };
  appearanceCache.write(storage, 7, { ...defaultAppearance, theme: 'forest', email: 'private' } as never);
  assert.equal(appearanceCache.read(storage, 7).theme, 'forest');
  assert.equal(appearanceCache.read(storage, 8).theme, 'sage');
  assert.equal([...values.values()][0].includes('private'), false);
  appearanceCache.clear(storage, 7);
  assert.equal(appearanceCache.read(storage, 7).theme, 'sage');
});
test('session changes discard preview and refuse stale responses; rollback uses newest saved value', () => {
  const session = new AppearanceSession();
  const first = session.select(1);
  session.accept(first, { ...defaultAppearance, theme: 'forest' });
  session.preview({ ...defaultAppearance, theme: 'violet' });
  assert.equal(session.current.theme, 'violet');
  session.rollback();
  assert.equal(session.current.theme, 'forest');
  const second = session.select(2);
  assert.equal(session.current.theme, 'sage');
  assert.equal(session.accept(first, { ...defaultAppearance, theme: 'carmine' }), false);
  session.accept(second, { ...defaultAppearance, theme: 'north' });
  session.preview({ ...defaultAppearance, font: 'onest' });
  session.accept(second, { ...defaultAppearance, theme: 'sand' });
  assert.equal(session.current.font, 'onest');
  session.rollback();
  assert.equal(session.current.theme, 'sand');
});

test('a delayed read cannot replace a newer saved version in the same account', () => {
  const session = new AppearanceSession();
  const ticket = session.select(7);
  assert.equal(session.accept(ticket, { ...defaultAppearance, theme: 'forest' }, 3), true);
  assert.equal(session.accept(ticket, { ...defaultAppearance, theme: 'violet' }, 2), false);
  assert.equal(session.current.theme, 'forest');
});
