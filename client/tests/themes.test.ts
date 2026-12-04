import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { themePreviews } from '../src/appearance.ts';
import type { ThemeId } from '../../shared/types.ts';
const css = readFileSync(new URL('../src/settings.css', import.meta.url), 'utf8');
function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const rgb = [1, 3, 5]
      .map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255)
      .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
    return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  };
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}
test('ten palettes keep body, secondary, action and error text above 4.5:1', () => {
  const root = Object.fromEntries(
    [...css.slice(0, css.indexOf(':root[data-theme')).matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map(
      (match) => [match[1], match[2]],
    ),
  );
  const themes = [...css.matchAll(/:root\[data-theme='(.*?)'\]\s*\{([^}]+)\}/g)];
  assert.equal(themes.length, 10);
  for (const [, name, body] of themes) {
    const tokens = {
      ...root,
      ...Object.fromEntries(
        [...body.matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map((match) => [match[1], match[2]]),
      ),
    };
    assert.equal(
      themePreviews[name as ThemeId].background,
      tokens.paper,
      `${name}: preview background must match theme`,
    );
    assert.equal(
      themePreviews[name as ThemeId].accent,
      tokens.accent,
      `${name}: preview accent must match theme`,
    );
    for (const [text, background] of [
      ['ink', 'paper'],
      ['ink', 'surface'],
      ['muted', 'surface'],
      ['muted', 'accent-soft'],
      ['accent', 'surface'],
      ['on-accent', 'accent'],
      ['on-accent', 'accent-strong'],
      ['sidebar-text', 'sidebar'],
      ['sidebar-muted', 'sidebar'],
      ['danger', 'danger-soft'],
    ]) {
      assert.ok(
        contrast(tokens[text], tokens[background]) >= 4.5,
        `${name}: ${text} on ${background} (${contrast(tokens[text], tokens[background]).toFixed(2)})`,
      );
    }
    assert.equal(
      body.includes('color-scheme: dark'),
      ['carmine', 'violet', 'forest', 'graphite', 'agora', 'lyceum'].includes(name),
    );
  }
});

test('the actual sidebar note hover selector remains legible on all dark sidebar palettes', () => {
  const baseCss = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  const selector = baseCss.match(/\.sidebar-note a:hover\s*\{([^}]+)\}/);
  assert.ok(selector, 'sidebar note hover rule must exist');
  const token = selector[1].match(/color:\s*var\(--([\w-]+)\)/)?.[1];
  assert.ok(token, 'hover foreground must use a theme token');
  const root = Object.fromEntries(
    [...css.slice(0, css.indexOf(':root[data-theme')).matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map(
      (match) => [match[1], match[2]],
    ),
  );
  for (const [, name, body] of css.matchAll(/:root\[data-theme='(.*?)'\]\s*\{([^}]+)\}/g)) {
    if (!['carmine', 'violet', 'forest'].includes(name)) continue;
    const tokens = {
      ...root,
      ...Object.fromEntries(
        [...body.matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map((match) => [match[1], match[2]]),
      ),
    };
    assert.ok(
      contrast(tokens[token], tokens.sidebar) >= 4.5,
      `${name}: actual .sidebar-note a:hover ${token} on sidebar = ${contrast(tokens[token], tokens.sidebar).toFixed(2)}`,
    );
  }
});
