import type { Express } from 'express';
import { route } from './http.js';

export const newsSource = 'https://iphras.ru/';
const entities: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  laquo: '«',
  raquo: '»',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};
function text(html: string) {
  return html
    .replace(/<br\s*\/?\s*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (_, key: string) => {
      if (!key.startsWith('#')) return entities[key] ?? ' ';
      const value = key[1]?.toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
      return value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
}
// shortcut: one institute's dated announcement headings; update this adapter if its markup changes.
export function parsePhilosophyNews(html: string) {
  const titles = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .filter((match) => /<strong\b/i.test(match[1]!))
    .map((match) => text(match[1]!))
    .filter(
      (title) =>
        title.length >= 30 &&
        title.length <= 300 &&
        /^[А-ЯЁA-Z]/u.test(title) &&
        /20\d{2}/.test(title) &&
        !/отч[её]т|должност|аттестаци/i.test(title),
    );
  return [...new Set(titles)].slice(0, 6).map((title) => ({ title, url: newsSource }));
}
export function configurePhilosophyNews(app: Express) {
  let cached: { items: ReturnType<typeof parsePhilosophyNews>; fetchedAt: string | null } = {
    items: [],
    fetchedAt: null,
  };
  let nextCheck = 0;
  let pending: Promise<void> | undefined;
  async function update() {
    try {
      const response = await fetch(newsSource, {
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
        headers: { 'User-Agent': 'CSID philosophy announcements (+https://csid.site)' },
      });
      if (!response.ok || !response.body) throw new Error('NEWS_SOURCE_UNAVAILABLE');
      const reader = response.body.getReader();
      let html = '',
        size = 0;
      const decoder = new TextDecoder('utf-8');
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 1_000_000) throw new Error('NEWS_SOURCE_TOO_LARGE');
          html += decoder.decode(value, { stream: true });
        }
      } finally {
        await reader.cancel();
      }
      const items = parsePhilosophyNews(html + decoder.decode());
      if (!items.length) throw new Error('NEWS_SOURCE_CHANGED');
      cached = { items, fetchedAt: new Date().toISOString() };
      nextCheck = Date.now() + 3_600_000;
    } catch {
      // Preserve the dated last successful snapshot; never invent replacement news.
      nextCheck = Date.now() + 60_000;
    }
  }
  app.get(
    '/api/philosophy-news',
    route(async (_req, res) => {
      if (Date.now() >= nextCheck) {
        pending ??= update().finally(() => {
          pending = undefined;
        });
        await pending;
      }
      res.setHeader('Cache-Control', 'public,max-age=300');
      res.json({
        ...cached,
        source: 'Институт философии РАН',
        sourceUrl: newsSource,
        stale: !cached.fetchedAt || Date.now() - Date.parse(cached.fetchedAt) > 3_600_000,
      });
    }),
  );
}
