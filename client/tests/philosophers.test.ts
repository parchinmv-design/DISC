import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterPhilosophers, findPhilosopher, philosophers } from '../src/data/philosophers';

test('philosopher lookup distinguishes missing articles', () => {
  assert.equal(findPhilosopher('socrates')?.name, 'Сократ');
  assert.equal(findPhilosopher('constructor'), undefined);
  assert.equal(findPhilosopher(undefined), undefined);
});

test('search combines name, alias, idea and tradition without case sensitivity', () => {
  assert.deepEqual(
    filterPhilosophers('  SOCRATES   этика ').map((p) => p.slug),
    ['socrates'],
  );
  assert.deepEqual(
    filterPhilosophers('золотая середина').map((p) => p.slug),
    ['aristotle'],
  );
  assert.ok(filterPhilosophers('силлогистическое').some((p) => p.slug === 'aristotle'));
  assert.equal(filterPhilosophers('неттакойфилософии').length, 0);
});

test('editorial catalog has at least ten complete, independently addressable articles', () => {
  assert.ok(philosophers.length >= 10);
  const slugs = new Set(philosophers.map((p) => p.slug));
  assert.equal(slugs.size, philosophers.length);
  for (const person of philosophers) {
    assert.match(person.slug, /^[a-z]+(?:-[a-z]+)*$/);
    assert.equal(person.ideas.length, 3);
    assert.ok(person.context.length > 200);
    assert.ok(person.works.length && person.sources.length >= 2);
    for (const source of person.sources) {
      const url = new URL(source.url);
      assert.equal(url.protocol, 'https:');
      assert.ok(['plato.stanford.edu', 'iep.utm.edu'].includes(url.hostname));
    }
    for (const slug of person.related) {
      assert.ok(slugs.has(slug), `${person.slug} links to missing ${slug}`);
      assert.notEqual(slug, person.slug);
    }
  }
});

test('readers can find alternate names, accented aliases and book titles', () => {
  assert.equal(filterPhilosophers('Авиценна')[0]?.slug, 'avicenna');
  assert.equal(filterPhilosophers('rene descartes')[0]?.slug, 'descartes');
  assert.equal(filterPhilosophers('второй пол')[0]?.slug, 'beauvoir');
  assert.ok(filterPhilosophers('', 'contemporary').every((p) => p.era === 'contemporary'));
});

test('era filters compose with search and tolerate unknown URL values', () => {
  assert.equal(filterPhilosophers('Платон', 'modern').length, 0);
  assert.equal(filterPhilosophers('', 'unknown').length, philosophers.length);
});
