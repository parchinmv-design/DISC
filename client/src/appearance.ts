import { defaultAppearance } from '../../shared/settings';
import { fontIds, themeIds, patternIds, type AppearanceSettings, type ThemeId } from '../../shared/types';
export const themePreviews: Record<
  ThemeId,
  { background: string; accent: string; tone: string; color: string }
> = {
  sage: { background: '#f7f6f2', accent: '#365f49', tone: 'Светлый', color: 'зелёный' },
  sand: { background: '#f8f3e9', accent: '#955231', tone: 'Светлый', color: 'медный' },
  north: { background: '#f1f5f7', accent: '#386b87', tone: 'Светлый', color: 'синий' },
  chalk: { background: '#edf0f3', accent: '#465177', tone: 'Светлый', color: 'индиго' },
  carmine: { background: '#1d171a', accent: '#f298a6', tone: 'Тёмный', color: 'розовый' },
  violet: { background: '#1c1926', accent: '#c5a6ee', tone: 'Тёмный', color: 'сиреневый' },
  forest: { background: '#14201c', accent: '#a7cc8b', tone: 'Тёмный', color: 'зелёный' },
  graphite: { background: '#171b21', accent: '#b5c7ed', tone: 'Тёмный', color: 'голубой' },
  agora: { background: '#1e1a18', accent: '#ffb075', tone: 'Тёмный', color: 'оранжевый' },
  lyceum: { background: '#171d22', accent: '#ddc58e', tone: 'Тёмный', color: 'золотой' },
};
const integer = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(-100, Math.min(100, Math.round(value))) : 0;
export function normalizeAppearance(value: unknown): AppearanceSettings {
  const item = value && typeof value === 'object' ? (value as Partial<AppearanceSettings>) : {};
  return {
    theme: themeIds.includes(item.theme!) ? item.theme! : defaultAppearance.theme,
    font: fontIds.includes(item.font!) ? item.font! : defaultAppearance.font,
    pattern: patternIds.includes(item.pattern!) ? item.pattern! : defaultAppearance.pattern,
    weight: integer(item.weight),
    textSize: integer(item.textSize),
    headingSize: integer(item.headingSize),
    interfaceSize: integer(item.interfaceSize),
  };
}
export function scale(value: number, min: number, max: number) {
  return value < 0 ? 1 + (integer(value) / 100) * (1 - min) : 1 + (integer(value) / 100) * (max - 1);
}
export function fontWeight(base: number, delta: number) {
  return Math.max(300, Math.min(700, base + integer(delta) * 2));
}
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;
export const appearanceCache = {
  key: (id: number) => `disc_appearance_v1:${id}`,
  read(storage: Storage, id: number) {
    try {
      return normalizeAppearance(JSON.parse(storage.getItem(this.key(id)) ?? 'null'));
    } catch {
      return { ...defaultAppearance };
    }
  },
  write(storage: Storage, id: number, value: AppearanceSettings) {
    try {
      storage.setItem(this.key(id), JSON.stringify(normalizeAppearance(value)));
    } catch {
      /* Saving to the server still works with storage disabled. */
    }
  },
  clear(storage: Storage, id: number) {
    try {
      storage.removeItem(this.key(id));
    } catch {
      /* Optional cache. */
    }
  },
};
export class AppearanceSession {
  private generation = 0;
  private version = -1;
  private saved: AppearanceSettings = { ...defaultAppearance };
  private draft: AppearanceSettings | null = null;
  get current() {
    return this.draft ?? this.saved;
  }
  select(_id: number | null, cached: AppearanceSettings = { ...defaultAppearance }) {
    this.saved = normalizeAppearance(cached);
    this.draft = null;
    this.version = -1;
    return ++this.generation;
  }
  accept(generation: number, value: AppearanceSettings, version?: number) {
    if (generation !== this.generation || (version !== undefined && version < this.version)) return false;
    if (version !== undefined) this.version = version;
    this.saved = normalizeAppearance(value);
    return true;
  }
  preview(value: AppearanceSettings) {
    this.draft = normalizeAppearance(value);
  }
  rollback() {
    this.draft = null;
  }
}
