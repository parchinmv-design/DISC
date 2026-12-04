import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchWindow } from '../src/feed-window.ts';

test('refresh retains a 24-item loaded window', async () => {
  const data = Array.from({ length: 36 }, (_, id) => id);
  const result = await fetchWindow(24, async (limit, offset) => data.slice(offset, offset + limit));
  assert.deepEqual(result, { items: data.slice(0, 24), hasMore: true });
});

test('loaded windows beyond API limit use bounded contiguous pages', async () => {
  const data = Array.from({ length: 260 }, (_, id) => id);
  const calls: [number, number][] = [];
  const result = await fetchWindow(228, async (limit, offset) => {
    calls.push([limit, offset]);
    return data.slice(offset, offset + limit);
  });
  assert.deepEqual(calls, [
    [100, 0],
    [100, 100],
    [28, 200],
  ]);
  assert.deepEqual(result, { items: data.slice(0, 228), hasMore: true });
});

test('short pages stop refresh and mark the feed exhausted', async () => {
  const data = Array.from({ length: 112 }, (_, id) => id);
  const calls: [number, number][] = [];
  const result = await fetchWindow(228, async (limit, offset) => {
    calls.push([limit, offset]);
    return data.slice(offset, offset + limit);
  });
  assert.deepEqual(calls, [
    [100, 0],
    [100, 100],
  ]);
  assert.deepEqual(result, { items: data, hasMore: false });
});

test('stale refreshes stop before issuing another page request', async () => {
  let current = true;
  let calls = 0;
  const result = await fetchWindow(
    228,
    async (limit) => {
      calls++;
      current = false;
      return Array.from({ length: limit }, (_, id) => id);
    },
    () => current,
  );
  assert.equal(result, null);
  assert.equal(calls, 1);
});
