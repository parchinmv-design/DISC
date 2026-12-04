import assert from 'node:assert/strict';
import { after, afterEach, test } from 'node:test';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head><title>CSID</title></head><body></body></html>', {
  url: 'https://disc.test/',
});
const globals = {
  window: dom.window,
  document: dom.window.document,
  navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement,
  IS_REACT_ACT_ENVIRONMENT: true,
};
const original = new Map(
  Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
);
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
const { act, createElement: h, StrictMode } = await import('react');
const { createRoot } = await import('react-dom/client');
const { MemoryRouter, Route, Routes, useLocation } = await import('react-router-dom');
const { default: PhilosophersPage } = await import('../src/pages/PhilosophersPage');
const { default: PhilosopherPage } = await import('../src/pages/PhilosopherPage');
let root: ReturnType<typeof createRoot>;
let container: HTMLDivElement;
function Location() {
  const location = useLocation();
  return h('output', { id: 'location' }, `${location.pathname}${location.search}`);
}
async function mount(entry = '/philosophers') {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      h(
        StrictMode,
        null,
        h(
          MemoryRouter,
          { initialEntries: [entry] },
          h(Location),
          h(
            Routes,
            null,
            h(Route, { path: '/philosophers', element: h(PhilosophersPage) }),
            h(Route, { path: '/philosophers/:slug', element: h(PhilosopherPage) }),
          ),
        ),
      ),
    ),
  );
}
async function click(selector: string) {
  const element = container.querySelector<HTMLElement>(selector);
  assert.ok(element, selector);
  await act(async () => element.click());
}
async function search(value: string) {
  const input = container.querySelector<HTMLInputElement>('input[type="search"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}
const cards = () => container.querySelectorAll('.philosopher-index-entry');
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  assert.equal(document.title, 'CSID');
});
after(() => {
  dom.window.close();
  for (const [key, descriptor] of original) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('guest can read the entire catalog without an account provider', async () => {
  await mount();
  assert.equal(cards().length, 12);
  assert.equal(container.querySelectorAll('h1').length, 1);
  assert.equal(document.title, 'Хроники философов · CSID');
  assert.equal(container.querySelector('[aria-current="page"]')?.textContent, 'Философы');
});

test('search filters immediately, updates URL and clears without losing focus', async () => {
  await mount();
  await search('Avicenna');
  assert.equal(cards().length, 1);
  assert.match(cards()[0].textContent!, /Ибн Сина/);
  assert.match(container.querySelector('#location')!.textContent!, /q=Avicenna/);
  await click('button[aria-label="Очистить поиск"]');
  assert.equal(cards().length, 12);
  assert.equal(document.activeElement?.id, 'philosopher-search');
});

test('era and search deep links survive opening an article and returning', async () => {
  await mount('/philosophers?q=Immanuel&era=modern');
  assert.equal(cards().length, 1);
  await click('a[aria-label="Читать: Иммануил Кант"]');
  assert.match(container.querySelector('h1')!.textContent!, /Иммануил Кант/);
  assert.equal(document.title, 'Иммануил Кант · Хроники философов · CSID');
  assert.equal(container.querySelectorAll('.philosopher-sources a').length, 2);
  await click('.philosopher-back');
  assert.equal(cards().length, 1);
  assert.equal(container.querySelector<HTMLInputElement>('input')!.value, 'Immanuel');
  assert.equal(container.querySelector('button[aria-pressed="true"]')!.textContent, 'Новое время');
});

test('empty results give a usable reset that restores the catalog', async () => {
  await mount('/philosophers?q=неттакогомысли&era=medieval');
  assert.equal(cards().length, 0);
  assert.match(container.querySelector('[role="status"]')!.textContent!, /0 мыслителей/);
  await click('.philosopher-empty button');
  assert.equal(cards().length, 12);
  assert.equal(document.activeElement?.id, 'philosopher-search');
});

test('invalid era values fall back to all eras and a valid filter replaces them', async () => {
  await mount('/philosophers?era=unknown');
  assert.equal(cards().length, 12);
  assert.equal(container.querySelector('button[aria-pressed="true"]')!.textContent, 'Все эпохи');
  const button = [...container.querySelectorAll('button')].find(
    (item) => item.textContent === 'Средние века',
  )!;
  await act(async () => button.click());
  assert.equal(cards().length, 1);
  assert.match(container.querySelector('#location')!.textContent!, /era=medieval/);
});

test('compact mobile era selector updates the same URL and result set', async () => {
  await mount();
  const select = container.querySelector<HTMLSelectElement>('.philosopher-era-select select')!;
  await act(async () => {
    select.value = 'medieval';
    select.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
  assert.equal(cards().length, 1);
  assert.match(cards()[0].textContent!, /Ибн Сина/);
  assert.match(container.querySelector('#location')!.textContent!, /era=medieval/);
});

test('article navigation changes content and title and exposes safe source links', async () => {
  await mount('/philosophers/epictetus');
  assert.match(container.querySelector('h1')!.textContent!, /Эпиктет/);
  assert.equal(container.querySelectorAll('.philosopher-ideas li').length, 3);
  for (const source of container.querySelectorAll('.philosopher-sources a')) {
    assert.equal(source.getAttribute('target'), '_blank');
    assert.equal(source.getAttribute('rel'), 'noopener noreferrer');
  }
  await click('.philosopher-related a[href="/philosophers/socrates"]');
  assert.match(container.querySelector('h1')!.textContent!, /Сократ/);
  assert.equal(document.title, 'Сократ · Хроники философов · CSID');
  assert.match(container.textContent!, /Собственных сочинений он не оставил/);
});

test('missing article is a recoverable page rather than a crash', async () => {
  await mount('/philosophers/unknown');
  assert.equal(container.querySelector('h1')!.textContent, 'Такого очерка пока нет');
  await click('a');
  assert.equal(cards().length, 12);
});
