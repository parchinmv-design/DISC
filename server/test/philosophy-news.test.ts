import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { once } from 'node:events';
import express from 'express';
import { parsePhilosophyNews, newsSource, configurePhilosophyNews } from '../src/philosophy-news.js';
test('institute adapter returns only bounded dated headings, plain text and its fixed source URL', () => {
  const html = `<p><strong>Меню</strong></p><p><strong>Семинар &laquo;Философия и технологии&raquo;, 9 ноября 2026 г.</strong></p><p><strong>Семинар &laquo;Философия и технологии&raquo;, 9 ноября 2026 г.</strong></p><p><strong>Конкурс на замещение должностей, 2026 г.</strong></p><p><strong>14 января 1934 г. — 31 октября 2026 г.</strong></p>`;
  const items = parsePhilosophyNews(html);
  assert.equal(items.length, 1);
  assert.ok(items[0]!.title.includes('«Философия и технологии»'));
  assert.equal(items[0]!.url, newsSource);
  assert.equal(
    parsePhilosophyNews(
      '<p><strong><span>Зас</span></strong><strong>едание философского семинара, 12 ноября 2026 г.</strong></p>',
    )[0]!.title,
    'Заседание философского семинара, 12 ноября 2026 г.',
  );
  assert.equal(parsePhilosophyNews('<strong>Неизвестная структура</strong>').length, 0);
  assert.equal(
    parsePhilosophyNews(
      Array.from(
        { length: 20 },
        (_, i) => `<p><strong>Семинар по философии культуры номер ${i}, 2026 г.</strong></p>`,
      ).join(''),
    ).length,
    6,
  );
});
test('news requests share a bounded source fetch; an unavailable source returns an honest empty state', async () => {
  const request = globalThis.fetch;
  for (const unavailable of [false, true]) {
    let calls = 0;
    const mocked = mock.method(
      globalThis,
      'fetch',
      async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        if (input !== newsSource) return request(input, init);
        calls++;
        if (unavailable) throw new Error('Offline');
        return new Response(
          '<p><strong>Семинар о природе человеческого сознания, 9 ноября 2026 г.</strong></p>',
        );
      },
    );
    const app = express();
    configurePhilosophyNews(app);
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const address = server.address();
      assert.ok(address && typeof address === 'object');
      const results = await Promise.all(
        Array.from({ length: 4 }, async () => {
          const response = await request(`http://127.0.0.1:${address.port}/api/philosophy-news`);
          assert.equal(response.status, 200);
          return response.json();
        }),
      );
      assert.equal(calls, 1);
      for (const result of results) {
        assert.equal(result.items.length, unavailable ? 0 : 1);
        assert.equal(result.stale, unavailable);
        assert.equal(result.sourceUrl, newsSource);
      }
    } finally {
      mocked.mock.restore();
      await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    }
  }
});
