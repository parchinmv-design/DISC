import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { defaultAppearance } from '../../shared/settings';
import type { AppearanceSettings, SettingsPatch, UserSettings } from '../../shared/types';
import { useApp } from './app-context';
import { api } from './api';
import { AppearanceSession, appearanceCache, scale } from './appearance';

interface AppearanceContextValue {
  settings: UserSettings | null;
  error: string;
  loading: boolean;
  preview: (value: AppearanceSettings) => void;
  rollback: () => void;
  saveSettings: (patch: SettingsPatch) => Promise<UserSettings | null>;
  reload: () => Promise<UserSettings | null>;
}
const Context = createContext<AppearanceContextValue | null>(null);
const families: Record<string, string> = {
  golos: 'Golos Text',
  manrope: 'Manrope',
  onest: 'Onest',
  montserrat: 'Montserrat',
  'noto-sans': 'Noto Sans',
  'noto-serif': 'Noto Serif',
};
const loadedFonts = new Set<string>();
function loadFont(font: string) {
  if (font === 'author') font = 'onest';
  if (loadedFonts.has(font)) return;
  loadedFonts.add(font);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `/fonts/${font}.css`;
  document.head.append(link);
}
export function AppearanceProvider({ children }: { children: ReactNode }) {
  const { user } = useApp();
  const id = user?.id ?? null;
  const identity = useRef(id);
  identity.current = id;
  const model = useRef(new AppearanceSession());
  const owner = useRef<number | null>(null);
  const generation = useRef(0);
  const [revision, rerender] = useState(0);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const render = useCallback(() => rerender((value) => value + 1), []);
  const saveSettings = useCallback(
    async (patch: SettingsPatch) => {
      // The request belongs to the session that started it, rather than to a form's lifetime.
      const snapshot = identity.current;
      const ticket = generation.current;
      if (!snapshot || owner.current !== snapshot) return null;
      const value = await api.updateSettings(patch);
      if (
        snapshot !== identity.current ||
        owner.current !== snapshot ||
        !model.current.accept(ticket, value.appearance, value.version)
      )
        return null;
      // accept updates the saved baseline while leaving any newer mounted preview intact.
      setSettings(value);
      appearanceCache.write(localStorage, snapshot, value.appearance);
      render();
      return value;
    },
    [render],
  );
  const reload = useCallback(async () => {
    const snapshot = identity.current;
    const ticket = generation.current;
    if (!snapshot) return null;
    setLoading(true);
    setError('');
    try {
      const value = await api.getSettings();
      if (snapshot !== identity.current || !model.current.accept(ticket, value.appearance, value.version))
        return null;
      setSettings(value);
      appearanceCache.write(localStorage, snapshot, value.appearance);
      render();
      return value;
    } catch (reason) {
      if (snapshot === identity.current && ticket === generation.current)
        setError(reason instanceof Error ? reason.message : 'Не удалось загрузить настройки.');
      return null;
    } finally {
      if (snapshot === identity.current && ticket === generation.current) setLoading(false);
    }
  }, [render]);
  useEffect(() => {
    if (owner.current !== null && owner.current !== id) appearanceCache.clear(localStorage, owner.current);
    owner.current = id;
    generation.current = model.current.select(
      id,
      id ? appearanceCache.read(localStorage, id) : { ...defaultAppearance },
    );
    setSettings(null);
    setError('');
    render();
    if (id) void reload();
    else setLoading(false);
    return () => {
      generation.current = model.current.select(null);
    };
  }, [id, reload, render]);
  useEffect(() => {
    if (!id) return;
    const changed = (event: StorageEvent) => {
      if (event.key === appearanceCache.key(id) || event.key === null) {
        model.current.accept(generation.current, appearanceCache.read(localStorage, id));
        render();
        void reload();
      }
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [id, reload, render]);
  const appearance = owner.current === id ? model.current.current : defaultAppearance;
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = appearance.theme;
    root.dataset.font = appearance.font;
    root.dataset.pattern = appearance.pattern;
    root.style.setProperty('--text-scale', String(scale(appearance.textSize, 0.85, 1.4)));
    root.style.setProperty('--heading-scale', String(scale(appearance.headingSize, 0.85, 1.3)));
    root.style.setProperty('--interface-scale', String(scale(appearance.interfaceSize, 0.9, 1.2)));
    root.style.setProperty('--weight-delta', String(appearance.weight * 2));
    root.style.setProperty('--font-sans', `'${families[appearance.font] ?? 'Onest'}', system-ui, sans-serif`);
    root.style.setProperty('--font-editorial', 'var(--font-sans)');
    root.style.setProperty('--font-heading', 'var(--font-sans)');
    loadFont(appearance.font);
  }, [appearance, revision]);
  const preview = useCallback(
    (value: AppearanceSettings) => {
      model.current.preview(value);
      render();
    },
    [render],
  );
  const rollback = useCallback(() => {
    model.current.rollback();
    render();
  }, [render]);
  return (
    <Context.Provider
      value={{
        settings: owner.current === id ? settings : null,
        error,
        loading,
        preview,
        rollback,
        saveSettings,
        reload,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useAppearance() {
  const context = useContext(Context);
  if (!context) throw new Error('AppearanceProvider is missing');
  return context;
}
