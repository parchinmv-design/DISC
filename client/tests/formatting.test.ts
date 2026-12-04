import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relativeDate, russianCount } from '../src/formatting.ts';

test('Russian card counts agree at singular, few, many and teen boundaries', () => {
  const examples = [
    [0, '0 откликов', '0 рефлексий'],
    [1, '1 отклик', '1 рефлексия'],
    [2, '2 отклика', '2 рефлексии'],
    [5, '5 откликов', '5 рефлексий'],
    [11, '11 откликов', '11 рефлексий'],
    [21, '21 отклик', '21 рефлексия'],
  ] as const;
  for (const [count, reactions, reflexions] of examples) {
    assert.equal(russianCount(count, ['отклик', 'отклика', 'откликов']), reactions);
    assert.equal(russianCount(count, ['рефлексия', 'рефлексии', 'рефлексий']), reflexions);
  }
});

test('relative dates use local midnight rather than elapsed 24-hour periods', () => {
  const now = new Date(2026, 9, 18, 0, 5);
  assert.equal(relativeDate(new Date(2026, 9, 17, 23, 55).toISOString(), now), 'Вчера');
  assert.equal(relativeDate(new Date(2026, 9, 18, 0, 1).toISOString(), now), 'Сегодня');
  const twoDaysAgo = new Date(2026, 9, 16, 23, 55);
  assert.equal(
    relativeDate(twoDaysAgo.toISOString(), now),
    new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' }).format(twoDaysAgo),
  );
});

test('relative dates handle SQL UTC timestamps and invalid dates', () => {
  const now = new Date(2026, 9, 18, 12);
  const sqlDate = now.toISOString().slice(0, 19).replace('T', ' ');
  assert.equal(relativeDate(sqlDate, now), 'Сегодня');
  assert.equal(relativeDate('not-a-date', now), '');
});
