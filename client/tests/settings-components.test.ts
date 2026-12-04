import assert from 'node:assert/strict';
import { after, afterEach, mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import type { AccountUser, ProfilePatch, SettingsPatch, UserSettings } from '../../shared/types.ts';
import { defaultAppearance, defaultPrivacy } from '../../shared/settings.ts';
import { api, ApiError } from '../src/api.ts';

// No page navigation, scripts or resource loading: this is a component test,
// not a substitute for browser layout, keyboard or screenshot verification.
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'https://disc.test/',
  pretendToBeVisual: true,
});
const globals = {
  window: dom.window,
  document: dom.window.document,
  navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement,
  HTMLInputElement: dom.window.HTMLInputElement,
  HTMLFormElement: dom.window.HTMLFormElement,
  Event: dom.window.Event,
  ResizeObserver: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
  HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
  localStorage: dom.window.localStorage,
  IS_REACT_ACT_ENVIRONMENT: true,
};
const original = new Map(
  Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
);
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, value, writable: true });

const { act, createElement: h, Fragment, StrictMode, useState } = await import('react');
const { createRoot } = await import('react-dom/client');
const { MemoryRouter, Route, Routes, useNavigate } = await import('react-router-dom');
const { AppContext } = await import('../src/app-context.ts');
const { AppearanceProvider } = await import('../src/appearance-context.tsx');
const { default: SettingsPage } = await import('../src/pages/SettingsPage.tsx');
const alice: AccountUser = {
  id: 1,
  username: 'Alice',
  role: 'newcomer',
  email: 'alice@example.test',
  bio: '',
  created_at: '2026-01-01T00:00:00Z',
  username_changed_at: null,
  next_username_change_at: '2026-01-31T00:00:00Z',
};

test('profile saves custom philosophy and a pending interest, validates word count and retains edits on failure', async () => {
  let fail = true;
  const writes: unknown[] = [];
  mock.method(api, 'getSettings', async () => saved());
  mock.method(api, 'updateProfile', async (patch: ProfilePatch) => {
    writes.push(patch);
    if (fail) throw Error('Нет соединения');
    return { ...alice, ...patch };
  });
  await mount('profile');
  const set = async (selector: string, value: string) =>
    act(async () => {
      const element = container.querySelector<HTMLInputElement>(selector)!;
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(
        element,
        value,
      );
      element.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
  await set('#settings-philosophy', 'Даосизм');
  await set('#settings-interest', 'История древней философии');
  await submit();
  assert.equal(writes.length, 0);
  assert.match(container.textContent!, /одно или два слова/);
  await set('#settings-interest', 'История идей');
  await submit();
  assert.equal(container.querySelector<HTMLInputElement>('#settings-interest')!.value, 'История идей');
  assert.match(container.textContent!, /Нет соединения/);
  fail = false;
  await submit();
  assert.equal(container.querySelector<HTMLInputElement>('#settings-interest')!.value, '');
  assert.deepEqual((writes.at(-1) as { interests: string[] }).interests, ['История идей']);
  assert.equal((writes.at(-1) as { philosophy: string }).philosophy, 'Даосизм');
});
test('a completed profile save updates the account after leaving the form', async () => {
  let finish!: (value: AccountUser) => void;
  mock.method(api, 'getSettings', async () => saved());
  mock.method(api, 'updateProfile', () => new Promise<AccountUser>((resolve) => (finish = resolve)));
  await mount('profile');
  await submit();
  await click(button('Leave settings'));
  await act(async () => finish({ ...alice, philosophy: 'Стоицизм', interests: ['Наука'] }));
  await click(button('Return to settings'));
  assert.equal(container.querySelector<HTMLInputElement>('#settings-philosophy')!.value, 'Стоицизм');
  assert.match(container.textContent!, /Наука/);
});
const saved = (version = 0, theme: UserSettings['appearance']['theme'] = 'sage'): UserSettings => ({
  version,
  appearance: { ...defaultAppearance, theme },
  privacy: { ...defaultPrivacy },
  invitationUsage: { receivedToday: 0, resetsAt: '2026-10-28T00:00:00Z' },
});
let root: ReturnType<typeof createRoot> | undefined;
let container: HTMLDivElement;
function Fixture({ section }: { section: string }) {
  const [user, updateUser] = useState<AccountUser | null>(alice);
  const navigate = useNavigate();
  return h(
    AppContext.Provider,
    {
      value: {
        user,
        updateUser,
        loading: false,
        socket: null,
        authenticate: () => {},
        logout: () => updateUser(null),
        requireAuth: () => Boolean(user),
        openAuth: () => {},
        notify: () => {},
      },
    },
    h(
      AppearanceProvider,
      null,
      h('button', { onClick: () => navigate('/outside') }, 'Leave settings'),
      h('button', { onClick: () => navigate(`/settings?section=${section}`) }, 'Return to settings'),
      h('button', { onClick: () => updateUser({ ...alice, id: 2, username: 'Bob' }) }, 'Switch account'),
      h('button', { onClick: () => updateUser(alice) }, 'Return to Alice'),
      h(
        Routes,
        null,
        h(Route, { path: '/settings', element: h(SettingsPage) }),
        h(Route, { path: '/outside', element: h('p', null, `Outside ${section}`) }),
      ),
    ),
  );
}
async function mount(section = 'appearance') {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      h(
        StrictMode,
        null,
        h(MemoryRouter, { initialEntries: [`/settings?section=${section}`] }, h(Fixture, { section })),
      ),
    );
  });
}
const button = (text: string) => {
  const element = [...container.querySelectorAll('button')].find(
    (node) => node.textContent?.trim() === text || node.getAttribute('aria-label') === text,
  );
  assert.ok(element, `Missing button: ${text}`);
  return element;
};
async function click(element: HTMLElement) {
  await act(async () => {
    element.click();
  });
}
async function theme(name: string) {
  const picker = container.querySelector<HTMLDetailsElement>('.theme-picker');
  if (picker && !picker.open) await click(picker.querySelector('summary')!);
  const element = container.querySelector<HTMLInputElement>(`input[name="theme"][value="${name}"]`);
  assert.ok(element);
  await click(element);
}
async function submit() {
  const form =
    container.querySelector('#settings-username')?.closest('form') ?? container.querySelector('form');
  assert.ok(form);
  await act(async () => {
    form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  });
}
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  container?.remove();
  mock.restoreAll();
  localStorage.clear();
});
after(() => {
  dom.window.close();
  for (const [key, descriptor] of original) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('appearance preview is immediate and section/route exits restore the saved theme', async () => {
  mock.method(api, 'getSettings', async () => saved(2, 'forest'));
  await mount();
  assert.equal(document.documentElement.dataset.theme, 'forest');
  await theme('violet');
  assert.equal(document.documentElement.dataset.theme, 'violet');
  await click(button('Конфиденциальность'));
  assert.equal(document.documentElement.dataset.theme, 'forest');
  await click(button('Оформление'));
  await theme('carmine');
  await click(button('Leave settings'));
  assert.equal(document.documentElement.dataset.theme, 'forest');
});

test('failed saves retain the actual selected input and preview, then allow retry', async () => {
  mock.method(api, 'getSettings', async () => saved());
  let attempts = 0;
  mock.method(api, 'updateSettings', async (input: SettingsPatch) => {
    attempts++;
    if (attempts === 1) throw new TypeError('Сеть недоступна.');
    return { ...saved(1), appearance: { ...defaultAppearance, ...input.appearance } };
  });
  await mount();
  await theme('north');
  await submit();
  assert.match(container.querySelector('[role="alert"]')!.textContent!, /Сеть недоступна/);
  assert.equal(container.querySelector<HTMLInputElement>('input[value="north"]')!.checked, true);
  assert.equal(document.documentElement.dataset.theme, 'north');
  await submit();
  assert.match(container.querySelector('[role="status"]')!.textContent!, /сохранены/);
  assert.equal(attempts, 2);
  await click(button('Leave settings'));
  assert.equal(document.documentElement.dataset.theme, 'north');
  assert.equal(JSON.parse(localStorage.getItem('disc_appearance_v1:1')!).theme, 'north');
});

test('409 preserves edited controls and only an explicit reload replaces the form', async () => {
  let latest = saved(1, 'sage');
  mock.method(api, 'getSettings', async () => latest);
  mock.method(api, 'updateSettings', async () => {
    throw new ApiError(409, 'Изменено в другой вкладке.', 'SETTINGS_CONFLICT');
  });
  await mount();
  await theme('sand');
  latest = saved(2, 'forest');
  await submit();
  assert.equal(document.documentElement.dataset.theme, 'sand');
  assert.equal(container.querySelector<HTMLInputElement>('input[value="sand"]')!.checked, true);
  await click(button('Загрузить сохранённые и заменить форму'));
  assert.equal(document.documentElement.dataset.theme, 'forest');
  assert.equal(container.querySelector<HTMLInputElement>('input[value="forest"]')!.checked, true);
});

test('background choices preview across routes, persist with appearance and reset without changing privacy', async () => {
  mock.method(api, 'getSettings', async () => saved());
  const writes: SettingsPatch[] = [];
  mock.method(api, 'updateSettings', async (patch: SettingsPatch) => {
    writes.push(patch);
    return { ...saved(1), appearance: { ...defaultAppearance, ...patch.appearance } };
  });
  await mount();
  assert.equal(container.querySelectorAll('input[name="pattern"]').length, 6);
  assert.equal(container.querySelectorAll('details').length, 2);
  assert.equal(container.querySelector('details')!.open, false);
  const choose = async (value: string) =>
    click(container.querySelector<HTMLInputElement>(`input[name="pattern"][value="${value}"]`)!);
  await choose('orbits');
  assert.equal(document.documentElement.dataset.pattern, 'orbits');
  await submit();
  assert.equal(writes[0].appearance?.pattern, 'orbits');
  assert.equal(writes[0].privacy, undefined);
  await choose('grid');
  await click(button('Leave settings'));
  assert.equal(document.documentElement.dataset.pattern, 'orbits');
  await click(button('Return to settings'));
  assert.equal(
    container.querySelector<HTMLInputElement>('input[name="pattern"][value="orbits"]')!.checked,
    true,
  );
  await click(button('Вернуть исходные настройки'));
  assert.equal(document.documentElement.dataset.pattern, 'none');
});

test('the three size controls, weight and font update the provider independently and reset to the author settings', async () => {
  mock.method(api, 'getSettings', async () => saved());
  await mount();
  async function setInput(selector: string, value: string) {
    const element = container.querySelector<HTMLInputElement | HTMLSelectElement>(selector);
    assert.ok(element);
    const prototype =
      element.tagName === 'SELECT'
        ? dom.window.HTMLSelectElement.prototype
        : dom.window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value')!.set!;
    await act(async () => {
      setter.call(element, value);
      element.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      element.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    });
  }
  await setInput('#settings-textSize', '100');
  await setInput('#settings-headingSize', '-100');
  await setInput('#settings-interfaceSize', '100');
  await setInput('#settings-weight', '-100');
  await setInput('#settings-font', 'onest');
  const style = document.documentElement.style;
  assert.equal(style.getPropertyValue('--text-scale'), '1.4');
  assert.equal(style.getPropertyValue('--heading-scale'), '0.85');
  assert.equal(style.getPropertyValue('--interface-scale'), '1.2');
  assert.equal(style.getPropertyValue('--weight-delta'), '-200');
  assert.equal(document.documentElement.dataset.font, 'onest');
  assert.ok(document.head.querySelector('link[href="/fonts/onest.css"]'));
  await click(button('Вернуть исходные настройки'));
  assert.equal(style.getPropertyValue('--text-scale'), '1');
  assert.equal(style.getPropertyValue('--heading-scale'), '1');
  assert.equal(style.getPropertyValue('--interface-scale'), '1');
  assert.equal(style.getPropertyValue('--weight-delta'), '0');
  assert.equal(document.documentElement.dataset.font, 'author');
});

test('a late save from the previous account cannot change the new account appearance', async () => {
  let resolveSave!: (value: UserSettings) => void;
  let reads = 0;
  mock.method(api, 'getSettings', async () => saved(0, ++reads > 2 ? 'north' : 'sage'));
  mock.method(
    api,
    'updateSettings',
    () =>
      new Promise<UserSettings>((resolve) => {
        resolveSave = resolve;
      }),
  );
  await mount();
  await theme('carmine');
  const form = container.querySelector('form')!;
  await act(async () => {
    form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  });
  await click(button('Switch account'));
  assert.equal(document.documentElement.dataset.theme, 'north');
  await act(async () => {
    resolveSave(saved(1, 'carmine'));
  });
  assert.equal(document.documentElement.dataset.theme, 'north');
  assert.equal(localStorage.getItem('disc_appearance_v1:1'), null);
  assert.equal(JSON.parse(localStorage.getItem('disc_appearance_v1:2')!).theme, 'north');
});

test('a save completed after route exit updates the saved baseline, cache and reopened form', async () => {
  let resolveSave!: (value: UserSettings) => void;
  let reads = 0;
  mock.method(api, 'getSettings', async () => {
    reads++;
    return saved();
  });
  mock.method(
    api,
    'updateSettings',
    () =>
      new Promise<UserSettings>((resolve) => {
        resolveSave = resolve;
      }),
  );
  await mount();
  const initialReads = reads;
  await theme('violet');
  await submit();
  await click(button('Leave settings'));
  assert.equal(document.documentElement.dataset.theme, 'sage');
  await act(async () => {
    resolveSave(saved(1, 'violet'));
  });
  assert.equal(document.documentElement.dataset.theme, 'violet');
  assert.equal(JSON.parse(localStorage.getItem('disc_appearance_v1:1')!).theme, 'violet');
  await click(button('Return to settings'));
  assert.equal(container.querySelector<HTMLInputElement>('input[value="violet"]')!.checked, true);
  assert.equal(reads, initialReads);
});

test('a pending appearance save rebases a different section without replacing its edited privacy controls', async () => {
  let resolveSave!: (value: UserSettings) => void;
  const patches: SettingsPatch[] = [];
  mock.method(api, 'getSettings', async () => saved());
  mock.method(api, 'updateSettings', (patch: SettingsPatch) => {
    patches.push(patch);
    if (patches.length === 1)
      return new Promise<UserSettings>((resolve) => {
        resolveSave = resolve;
      });
    return Promise.resolve({ ...saved(2, 'violet'), privacy: { ...defaultPrivacy, ...patch.privacy } });
  });
  await mount();
  await theme('violet');
  await submit();
  await click(button('Конфиденциальность'));
  await click(container.querySelector<HTMLButtonElement>('button[role="switch"]')!);
  await act(async () => {
    resolveSave(saved(1, 'violet'));
  });
  assert.equal(document.documentElement.dataset.theme, 'violet');
  assert.equal(
    container.querySelector<HTMLButtonElement>('button[role="switch"]')!.getAttribute('aria-checked'),
    'false',
  );
  await submit();
  assert.equal(patches[1].version, 1);
  assert.equal(patches[1].privacy!.showPersonalInfo, false);
  assert.equal(patches[1].appearance, undefined);
});

test('a newer mounted appearance draft survives the earlier save, rebases its version and rolls back to that save', async () => {
  let resolveSave!: (value: UserSettings) => void;
  const patches: SettingsPatch[] = [];
  mock.method(api, 'getSettings', async () => saved());
  mock.method(api, 'updateSettings', (patch: SettingsPatch) => {
    patches.push(patch);
    if (patches.length === 1)
      return new Promise<UserSettings>((resolve) => {
        resolveSave = resolve;
      });
    return Promise.resolve({ ...saved(2), appearance: { ...defaultAppearance, ...patch.appearance } });
  });
  await mount();
  await theme('violet');
  await submit();
  await click(button('Конфиденциальность'));
  await click(button('Оформление'));
  await theme('sand');
  await act(async () => {
    resolveSave({
      ...saved(1, 'violet'),
      appearance: { ...defaultAppearance, theme: 'violet', textSize: 40 },
    });
  });
  assert.equal(document.documentElement.dataset.theme, 'sand');
  assert.equal(container.querySelector<HTMLInputElement>('input[value="sand"]')!.checked, true);
  assert.equal(container.querySelector<HTMLInputElement>('#settings-textSize')!.value, '40');
  assert.equal(JSON.parse(localStorage.getItem('disc_appearance_v1:1')!).theme, 'violet');
  await click(button('Leave settings'));
  assert.equal(document.documentElement.dataset.theme, 'violet');
  await click(button('Return to settings'));
  await theme('sand');
  await submit();
  assert.equal(patches[1].version, 1);
  assert.equal(patches[1].appearance!.textSize, 40);
});

test('the previous account generation cannot apply a pending save after switching away and back to the same ID', async () => {
  let resolveSave!: (value: UserSettings) => void;
  let reads = 0;
  mock.method(api, 'getSettings', async () =>
    saved(0, ++reads <= 2 ? 'sage' : reads === 3 ? 'north' : 'forest'),
  );
  mock.method(
    api,
    'updateSettings',
    () =>
      new Promise<UserSettings>((resolve) => {
        resolveSave = resolve;
      }),
  );
  await mount();
  await theme('carmine');
  await submit();
  await click(button('Switch account'));
  await click(button('Return to Alice'));
  assert.equal(document.documentElement.dataset.theme, 'forest');
  await act(async () => {
    resolveSave(saved(1, 'carmine'));
  });
  assert.equal(document.documentElement.dataset.theme, 'forest');
  assert.equal(JSON.parse(localStorage.getItem('disc_appearance_v1:1')!).theme, 'forest');
});

test('a section save racing the earlier response keeps its draft through 409 and retries with the rebased version', async () => {
  let resolveSave!: (value: UserSettings) => void;
  const patches: SettingsPatch[] = [];
  mock.method(api, 'getSettings', async () => saved());
  mock.method(api, 'updateSettings', (patch: SettingsPatch) => {
    patches.push(patch);
    if (patches.length === 1)
      return new Promise<UserSettings>((resolve) => {
        resolveSave = resolve;
      });
    if (patches.length === 2)
      throw new ApiError(409, 'Изменено предыдущим сохранением.', 'SETTINGS_CONFLICT');
    return Promise.resolve({ ...saved(2, 'violet'), privacy: { ...defaultPrivacy, ...patch.privacy } });
  });
  await mount();
  await theme('violet');
  await submit();
  await click(button('Конфиденциальность'));
  await click(container.querySelector<HTMLButtonElement>('button[role="switch"]')!);
  await submit();
  assert.equal(patches[1].version, 0);
  assert.match(container.querySelector('[role="alert"]')!.textContent!, /предыдущим сохранением/);
  assert.equal(
    container.querySelector<HTMLButtonElement>('button[role="switch"]')!.getAttribute('aria-checked'),
    'false',
  );
  await act(async () => {
    resolveSave(saved(1, 'violet'));
  });
  assert.equal(
    container.querySelector<HTMLButtonElement>('button[role="switch"]')!.getAttribute('aria-checked'),
    'false',
  );
  assert.match(container.querySelector('[role="status"]')!.textContent!, /изменения остались в форме/);
  await submit();
  assert.equal(patches[2].version, 1);
  assert.equal(patches[2].privacy!.showPersonalInfo, false);
  assert.equal(document.documentElement.dataset.theme, 'violet');
});
