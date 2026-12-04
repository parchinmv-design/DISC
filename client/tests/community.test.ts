import { test } from 'node:test';
import assert from 'node:assert/strict';
import { threadRows } from '../src/threads.ts';
import { accountAge } from '../src/formatting.ts';
import { interestError } from '../../shared/profile.ts';
import type { Reflexion } from '../../shared/types';

const item = (id: number, parent_id: number | null = null) => ({ id, parent_id }) as Reflexion;
test('threads keep siblings in order and collapse only descendants, with deep trees safe', () => {
  const data = [item(4, 2), item(3), item(2, 1), item(1)];
  assert.deepEqual(
    threadRows(data, new Set()).map((r) => [r.item.id, r.depth, r.descendants]),
    [
      [1, 0, 2],
      [2, 1, 1],
      [4, 2, 0],
      [3, 0, 0],
    ],
  );
  assert.deepEqual(
    threadRows(data, new Set([2])).map((r) => r.item.id),
    [1, 2, 3],
  );
  const deep = Array.from({ length: 5000 }, (_, i) => item(i + 1, i || null));
  assert.equal(threadRows(deep, new Set()).at(-1)?.depth, 4999);
});
test('thread rendering recovers orphaned and cyclic data without dropping or duplicating replies', () => {
  assert.deepEqual(
    threadRows([item(1, 99), item(2, 3), item(3, 2)], new Set()).map((r) => r.item.id),
    [1, 2, 3],
  );
});

test('thread rails continue an ancestor past its nested branch and stop at the final sibling', () => {
  const rows = threadRows([item(1), item(2, 1), item(3, 2), item(4, 1)], new Set());
  assert.equal(rows[1].hasNextSibling, true);
  assert.deepEqual(rows[2].rails, [0]);
  assert.equal(rows[3].hasNextSibling, false);
  const closed = threadRows([item(1), item(2, 1), item(3, 2)], new Set([1]));
  assert.equal(closed.length, 1);
  assert.equal(closed[0].descendants, 2);
});
test('bottom hide belongs to the last visible descendant of each expanded root', () => {
  const items = [item(1), item(2, 1), item(3, 2), item(4, 1), item(5), item(6, 5)];
  const rows = threadRows(items, new Set());
  assert.equal(rows.find((row) => row.item.id === 3)?.closingRoot, undefined);
  assert.equal(rows.find((row) => row.item.id === 4)?.closingRoot?.id, 1);
  assert.equal(rows.find((row) => row.item.id === 6)?.closingRoot?.id, 5);
  const nestedClosed = threadRows(items, new Set([2]));
  assert.equal(nestedClosed.find((row) => row.item.id === 4)?.closingRoot?.descendants, 3);
  const rootClosed = threadRows(items, new Set([1]));
  assert.equal(rootClosed[0].closingRoot, undefined);
});
test('account age uses complete days and Russian plurals', () => {
  assert.equal(accountAge('2026-10-27 00:00:00', new Date('2026-10-28T00:00:00Z')), '1 день');
  assert.equal(accountAge('2026-10-06T00:00:00Z', new Date('2026-10-28T00:00:00Z')), '22 дня');
  assert.equal(accountAge('bad'), '');
  assert.equal(accountAge('2030-01-01'), 'меньше дня');
});
test('custom interests reject three words, duplicates and a sixth choice', () => {
  assert.equal(interestError('Древняя философия', []), '');
  assert.ok(interestError('История древней философии', []));
  assert.ok(interestError('СТОИЦИЗМ', ['Стоицизм']));
  assert.ok(interestError('Искусство', ['1', '2', '3', '4', '5']));
});
