import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cropRectangle } from '../src/avatar-crop.ts';
test('avatar crop is square, centered at default, and never leaves the source at zoom or position limits', () => {
  assert.deepEqual(cropRectangle(1200, 800, 1, 0.5, 0.5), { x: 200, y: 0, size: 800 });
  for (const [w, h] of [
    [1200, 800],
    [800, 1200],
    [800, 800],
  ])
    for (const zoom of [1, 2, 3])
      for (const x of [-1, 0, 0.5, 1, 2])
        for (const y of [-1, 0, 0.5, 1, 2]) {
          const crop = cropRectangle(w, h, zoom, x, y);
          assert.ok(
            crop.size > 0 &&
              crop.x >= 0 &&
              crop.y >= 0 &&
              crop.x + crop.size <= w + 0.001 &&
              crop.y + crop.size <= h + 0.001,
          );
        }
  assert.throws(() => cropRectangle(0, 100, 1, 0, 0));
  assert.throws(() => cropRectangle(100, 100, NaN, 0, 0));
});
