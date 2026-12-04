import assert from 'node:assert/strict';
import { after, afterEach, mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import type { ReactNode } from 'react';
import type { AccountUser, Reflexion } from '../../shared/types';
import { api } from '../src/api';
const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'https://disc.test/',
  pretendToBeVisual: true,
});
const globals = {
  window: dom.window,
  document: dom.window.document,
  navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement,
  Element: dom.window.Element,
  SVGElement: dom.window.SVGElement,
  HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
  Image: class {
    naturalWidth = 800;
    naturalHeight = 600;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_value: string) {
      queueMicrotask(() => this.onload?.());
    }
  },
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const original = new Map(
  Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
);
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
dom.window.HTMLElement.prototype.scrollIntoView = function () {};
dom.window.HTMLDialogElement.prototype.showModal = function () {
  this.setAttribute('open', '');
};
dom.window.HTMLDialogElement.prototype.close = function () {
  this.removeAttribute('open');
};
Object.defineProperty(dom.window, 'matchMedia', {
  value: (media: string) => ({
    matches: media === '(prefers-reduced-motion)',
    media,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }),
});
const { act, createElement: h, StrictMode, useState } = await import('react');
const { createRoot } = await import('react-dom/client');
const { MemoryRouter } = await import('react-router-dom');
const { AppContext } = await import('../src/app-context');
const { Discussion } = await import('../src/components/Discussion');
const { SaveButton } = await import('../src/components/SaveButton');
const { AvatarSettings } = await import('../src/components/AvatarSettings');
const { Avatar } = await import('../src/components/ui');
const { ChroniclePoll } = await import('../src/components/ChroniclePoll');
const { ChronicleSpotlight } = await import('../src/components/ChronicleSpotlight');
const { PhilosophyNews } = await import('../src/components/PhilosophyNews');
const { chronicleCountdown } = await import('../src/chronicle-clock');
import type { ChronicleCurrent, ChronicleRound } from '../../shared/chronicles';
const rootItem: Reflexion = {
  id: 1,
  parent_id: null,
  object_id: 4,
  author_id: 1,
  author_name: 'Алина',
  content: 'Начало мысли',
  created_at: '2026-10-28T00:00:00Z',
  reactions: {},
  my_reaction: null,
};
const child = {
  ...rootItem,
  id: 2,
  parent_id: 1,
  author_id: 2,
  author_name: 'Борис',
  content: 'Другой взгляд',
};
let root: ReturnType<typeof createRoot>;
let container: HTMLDivElement;
const context = {
  user: {
    id: 1,
    username: 'Алина',
    email: null,
    bio: '',
    role: 'newcomer',
    username_changed_at: null,
    next_username_change_at: '2026-11-28T00:00:00Z',
  },
  loading: false,
  socket: null,
  authenticate() {},
  updateUser() {},
  logout() {},
  requireAuth: () => true,
  openAuth() {},
  notify() {},
};
function Fixture() {
  const [items, setItems] = useState([rootItem, child]);
  return h(Discussion, {
    objectId: 4,
    authorId: 1,
    items,
    onChange: (value: Reflexion) =>
      setItems((previous) => [...previous.filter((item) => item.id !== value.id), value]),
  });
}
async function mount(element: ReactNode = h(Fixture), entry = '/') {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      h(
        StrictMode,
        null,
        h(MemoryRouter, { initialEntries: [entry] }, h(AppContext.Provider, { value: context }, element)),
      ),
    ),
  );
}
async function click(selector: string) {
  const element = container.querySelector<HTMLElement>(selector);
  assert.ok(element, selector);
  await act(async () => element.click());
}
async function type(selector: string, value: string) {
  const input = container.querySelector<HTMLTextAreaElement>(selector)!;
  assert.ok(input, selector);
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!.call(
      input,
      value,
    );
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}
async function submit(selector: string) {
  await act(async () => {
    container
      .querySelector(selector)!
      .dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  });
}
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  mock.restoreAll();
});
after(() => {
  dom.window.close();
  for (const [key, descriptor] of original) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

const pollRound: ChronicleRound = {
  id: 7,
  number: 1,
  phase: 'voting',
  startsAt: 1,
  votingEndsAt: 86_400_001,
  endsAt: 604_800_001,
  options: Array.from({ length: 5 }, (_, i) => ({
    id: i + 1,
    position: i,
    title: `Тема ${i + 1}`,
    description: 'Вводная',
    votes: i === 0 ? 2 : 0,
  })),
  totalVotes: 2,
  myVote: null,
  winnerId: null,
  observationId: null,
  reflexionCount: 0,
  reactionCount: 0,
};
test('archived discussion preserves readable branches while removing editors and disabling all votes', async () => {
  const writes = mock.method(api, 'addReflexion');
  await mount(
    h(Discussion, { objectId: 4, authorId: 1, items: [rootItem, child], readOnly: true, onChange() {} }),
  );
  assert.equal(container.querySelector('textarea'), null);
  assert.equal(container.querySelector('.reply-button'), null);
  assert.ok(container.textContent?.includes('Другой взгляд'));
  assert.match(container.textContent!, /Обсуждение завершено/);
  assert.ok(
    [...container.querySelectorAll<HTMLButtonElement>('.thread-votes button')].every(
      (button) => button.disabled,
    ),
  );
  await click('.thread-replies-toggle');
  assert.ok(!container.textContent?.includes('Другой взгляд'));
  await click('.thread-replies-toggle');
  assert.ok(container.textContent?.includes('Другой взгляд'));
  assert.equal(writes.mock.callCount(), 0);
});

test('poll keeps a choice on network failure and confirms it only after a successful save', async () => {
  let fail = true;
  const accepted: ChronicleCurrent[] = [];
  const write = mock.method(api, 'voteChronicle', async (id: number, optionId: number) => {
    if (fail) throw Error('Сеть недоступна');
    return { serverNow: 1, current: { ...pollRound, myVote: optionId }, canManage: false };
  });
  await mount(
    h(ChroniclePoll, { round: pollRound, expired: false, onVoted: (value) => accepted.push(value) }),
  );
  await click('input[value="3"]');
  await submit('form');
  assert.match(container.textContent!, /Сеть недоступна/);
  assert.equal(container.querySelector<HTMLInputElement>('input[value="3"]')?.checked, true);
  assert.equal(accepted.length, 0);
  fail = false;
  await submit('form');
  assert.equal(accepted[0]?.current.myVote, 3);
  assert.deepEqual(write.mock.calls[1]?.arguments, [7, 3]);
});

test('expired poll prevents submissions even if a form submit is dispatched directly', async () => {
  const write = mock.method(api, 'voteChronicle');
  await mount(h(ChroniclePoll, { round: { ...pollRound, myVote: 1 }, expired: true, onVoted() {} }));
  assert.equal(container.querySelector('fieldset')?.disabled, true);
  await submit('form');
  assert.equal(write.mock.callCount(), 0);
  assert.ok(container.textContent?.includes('Ваш голос'));
});

test('a pending vote from an earlier account generation is ignored after switching away and back', async () => {
  let finish!: (value: ChronicleCurrent) => void;
  let switchAccount!: (id: number) => void;
  const accepted: ChronicleCurrent[] = [];
  mock.method(
    api,
    'voteChronicle',
    () =>
      new Promise<ChronicleCurrent>((resolve) => {
        finish = resolve;
      }),
  );
  function Accounts() {
    const [id, setId] = useState(1);
    switchAccount = setId;
    return h(
      AppContext.Provider,
      { value: { ...context, user: { ...context.user, id } } },
      h(ChroniclePoll, { round: pollRound, expired: false, onVoted: (value) => accepted.push(value) }),
    );
  }
  await mount(h(Accounts));
  await click('input[value="2"]');
  await submit('form');
  await act(async () => switchAccount(2));
  await act(async () => switchAccount(1));
  await act(async () => finish({ serverNow: 1, current: { ...pollRound, myVote: 2 }, canManage: false }));
  assert.equal(accepted.length, 0);
  assert.equal(container.querySelector<HTMLInputElement>('input[value="2"]')?.checked, false);
});

test('a delayed poll read cannot overwrite the newly accepted vote', async () => {
  const base: ChronicleCurrent = { serverNow: 1, current: pollRound, canManage: false };
  let delayed: ((value: ChronicleCurrent) => void) | undefined;
  let update: () => void = () => {};
  const socket = {
    on(event: string, handler: () => void) {
      if (event === 'chronicle_update') update = handler;
    },
    off() {},
  };
  mock.method(api, 'getChronicle', async () => base);
  mock.method(api, 'voteChronicle', async () => {
    update();
    return { ...base, current: { ...pollRound, myVote: 2 } };
  });
  const originalSocket = context.socket;
  context.socket = socket as never;
  try {
    await mount(h(ChronicleSpotlight));
    mock.method(
      api,
      'getChronicle',
      () =>
        new Promise<ChronicleCurrent>((resolve) => {
          delayed = resolve;
        }),
    );
    await click('input[value="2"]');
    await submit('form');
    assert.match(container.textContent!, /Голос сохранён/);
    await act(async () => delayed?.(base));
    assert.match(container.textContent!, /Голос сохранён/);
    assert.ok(container.querySelector<HTMLInputElement>('input[value="2"]')?.checked);
  } finally {
    context.socket = originalSocket;
  }
});

test('countdown never shows negative time and retains seconds at the boundary', () => {
  assert.equal(chronicleCountdown(144 * 3_600_000), '144 ч 0 мин');
  assert.equal(chronicleCountdown(59_000), '59 с');
  assert.equal(chronicleCountdown(-1), 'Обновляем этап…');
});

test('replying to a reply sends its parent, retains the draft on failure and renders nested content on retry', async () => {
  const sent: unknown[][] = [];
  let fail = true;
  mock.method(api, 'addReflexion', async (...args: unknown[]) => {
    sent.push(args);
    if (fail) throw Error('Сеть недоступна');
    return { ...rootItem, id: 3, parent_id: 2, content: 'Продолжение' };
  });
  await mount();
  await click('#reflexion-2 .reply-button');
  const input = container.querySelector<HTMLTextAreaElement>('#reply-content-2')!;
  await type('#reply-content-2', 'Продолжение');
  await submit('#reflexion-2 form');
  assert.equal(input.value, 'Продолжение');
  assert.match(container.textContent!, /Сеть недоступна/);
  fail = false;
  await submit('#reflexion-2 form');
  assert.deepEqual(sent[1], [4, 'Продолжение', 2]);
  assert.equal(container.querySelector('#reply-editor-2'), null);
  assert.match(container.querySelector('#reflexion-3')!.textContent!, /Продолжение/);
  assert.equal(container.querySelector('#reflexion-2 .thread-author-badge'), null);
  assert.equal(container.querySelector('#reflexion-3 .thread-author-badge')?.textContent, 'Автор');
  assert.equal(container.querySelector('#reflexion-3 .thread-replies-toggle'), null);
  await click('#reflexion-1 .thread-replies-toggle');
  assert.equal(container.querySelector('#reflexion-2'), null);
  assert.equal(container.querySelector('#reflexion-3'), null);
  assert.match(container.querySelector('#reflexion-1')!.textContent!, /Начало мысли/);
  assert.match(
    container.querySelector('#reflexion-1 .thread-replies-toggle')!.textContent!,
    /Показать 2 ответа/,
  );
  await click('#reflexion-1 .thread-replies-toggle');
  assert.ok(container.querySelector('#reflexion-3'));
});

test('inline replies preserve independent drafts, hide with Escape and return focus without scrolling to the main form', async () => {
  const scroll = mock.method(dom.window.HTMLElement.prototype, 'scrollIntoView', function () {});
  await mount();
  await type('#reflection-content', 'Отдельная мысль');
  await click('#reflexion-2 .reply-button');
  assert.equal(document.activeElement?.id, 'reply-content-2');
  assert.ok(container.querySelector('#reflexion-2 form'));
  assert.equal(container.querySelector('#reflexion-1 form'), null);
  await type('#reply-content-2', 'Черновик для Бориса');
  await click('#reflexion-1 .reply-button');
  await type('#reply-content-1', 'Черновик для Алины');
  await click('#reflexion-1 form .thread-hide');
  assert.equal(document.activeElement?.id, 'reply-trigger-1');
  assert.equal(container.querySelector('#reply-editor-1'), null);
  await click('#reflexion-2 .reply-button');
  assert.equal(
    container.querySelector<HTMLTextAreaElement>('#reply-content-2')!.value,
    'Черновик для Бориса',
  );
  await act(async () =>
    container
      .querySelector('#reply-content-2')!
      .dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
  );
  assert.equal(document.activeElement?.id, 'reply-trigger-2');
  assert.equal(container.querySelector('#reply-editor-2'), null);
  assert.equal(container.querySelector<HTMLTextAreaElement>('#reflection-content')!.value, 'Отдельная мысль');
  assert.equal(scroll.mock.callCount(), 0);
  await click('#reflexion-1 .reply-button');
  assert.equal(container.querySelector<HTMLTextAreaElement>('#reply-content-1')!.value, 'Черновик для Алины');
});

test('late reply completion only clears its own draft and leaves another open editor focused', async () => {
  let complete!: (item: Reflexion) => void;
  const post = mock.method(
    api,
    'addReflexion',
    () =>
      new Promise<Reflexion>((resolve) => {
        complete = resolve;
      }),
  );
  await mount();
  await type('#reflection-content', 'Основной черновик');
  await click('#reflexion-2 .reply-button');
  await type('#reply-content-2', 'Отправленный ответ');
  await submit('#reflexion-2 form');
  await submit('#reflexion-2 form');
  assert.equal(post.mock.callCount(), 1);
  assert.equal(container.querySelector<HTMLTextAreaElement>('#reply-content-2')!.disabled, true);
  await click('#reflexion-1 .reply-button');
  await type('#reply-content-1', 'Другой черновик');
  await act(async () => complete({ ...rootItem, id: 3, parent_id: 2, content: 'Отправленный ответ' }));
  assert.equal(document.activeElement?.id, 'reply-content-1');
  assert.equal(container.querySelector<HTMLTextAreaElement>('#reply-content-1')!.value, 'Другой черновик');
  assert.equal(
    container.querySelector<HTMLTextAreaElement>('#reflection-content')!.value,
    'Основной черновик',
  );
  await click('#reflexion-2 .reply-button');
  assert.equal(container.querySelector<HTMLTextAreaElement>('#reply-content-2')!.value, '');
  assert.ok(container.querySelector('#reflexion-3'));
});

test('bottom branch control hides only its replies and restores the parent control focus', async () => {
  await mount();
  const hide = container.querySelector<HTMLButtonElement>('#reflexion-2 .thread-branch-hide')!;
  assert.ok(hide);
  assert.equal(hide.textContent, 'Скрыть');
  await act(async () => hide.click());
  assert.equal(container.querySelector('#reflexion-2'), null);
  assert.equal(document.activeElement, container.querySelector('#reflexion-1 .thread-replies-toggle'));
  assert.match(
    container.querySelector('#reflexion-1 .thread-replies-toggle')!.textContent!,
    /Показать 1 ответ/,
  );
});

test('publishing a main reflection leaves the active inline draft intact and sends no reply parent', async () => {
  const post = mock.method(api, 'addReflexion', async () => ({ ...rootItem, id: 3, content: 'Новая мысль' }));
  await mount();
  await type('#reflection-content', 'Новая мысль');
  await click('#reflexion-2 .reply-button');
  await type('#reply-content-2', 'Незаконченный ответ');
  await submit('form[aria-label="Новая рефлексия"]');
  assert.deepEqual(post.mock.calls[0].arguments, [4, 'Новая мысль', undefined]);
  assert.equal(container.querySelector<HTMLTextAreaElement>('#reflection-content')!.value, '');
  assert.equal(
    container.querySelector<HTMLTextAreaElement>('#reply-content-2')!.value,
    'Незаконченный ответ',
  );
  assert.ok(container.querySelector('#reflexion-3'));
});

test('hash links scroll once, new replies do not jump back to that anchor', async () => {
  const scroll = mock.method(dom.window.HTMLElement.prototype, 'scrollIntoView', function () {});
  mock.method(api, 'addReflexion', async () => ({ ...rootItem, id: 3, parent_id: 2, content: 'Ответ' }));
  await mount(h(Fixture), '/observations/4#reflexion-1');
  assert.equal(scroll.mock.callCount(), 1);
  await click('#reflexion-2 .reply-button');
  await type('#reply-content-2', 'Ответ');
  await submit('#reflexion-2 form');
  assert.equal(scroll.mock.callCount(), 1);
});

test('guests can request authentication without opening a reply editor', async () => {
  const requireAuth = mock.fn(() => false);
  await mount(h(AppContext.Provider, { value: { ...context, user: null, requireAuth } }, h(Fixture)));
  await click('#reflexion-2 .reply-button');
  assert.equal(requireAuth.mock.callCount(), 1);
  assert.equal(container.querySelector('textarea'), null);
  assert.equal(container.querySelector('.inline-reply-reveal'), null);
});
test('reply votes display selected state, switch and clear without affecting another reply', async () => {
  const votes: unknown[][] = [];
  mock.method(api, 'reactReflexion', async (id: number, type: 'aware' | 'chaotic' | null) => {
    votes.push([id, type]);
    return { reactions: type ? { [type]: 1 } : {}, my_reaction: type };
  });
  await mount();
  await click('#reflexion-2 button[title="Осознанно"]');
  assert.equal(
    container.querySelector('#reflexion-2 button[title="Осознанно"]')!.getAttribute('aria-pressed'),
    'true',
  );
  await click('#reflexion-2 button[title="Хаотично"]');
  await click('#reflexion-2 button[title="Хаотично"]');
  assert.deepEqual(votes, [
    [2, 'aware'],
    [2, 'chaotic'],
    [2, null],
  ]);
  assert.equal(
    container.querySelector('#reflexion-1 button[title="Осознанно"]')!.getAttribute('aria-pressed'),
    'false',
  );
});

test('deep branches keep the capped ancestor rail connected until its final sibling', async () => {
  const items = [
    rootItem,
    child,
    { ...child, id: 3, parent_id: 2 },
    { ...child, id: 4, parent_id: 3 },
    { ...child, id: 5, parent_id: 4 },
    { ...child, id: 6, parent_id: 3 },
  ];
  await mount(h(Discussion, { objectId: 4, authorId: 1, items, onChange() {} }));
  const rails = container.querySelectorAll('#reflexion-5 .thread-rail');
  assert.equal(rails.length, 1);
  assert.equal(rails[0].classList.contains('thread-rail-end'), false);
  assert.equal(
    container.querySelector('#reflexion-6 .thread-rail')?.classList.contains('thread-rail-end'),
    true,
  );
});
test('saved state changes only after success and errors preserve a usable button', async () => {
  let fail = true;
  mock.method(api, 'saveObject', async (id: number, saved: boolean) => {
    if (fail) throw Error('Нет сети');
    return { is_saved: saved };
  });
  await mount(h(SaveButton, { id: 4, saved: false }));
  await click('button');
  assert.equal(container.querySelector('button')!.getAttribute('aria-pressed'), 'false');
  fail = false;
  await click('button');
  assert.equal(container.querySelector('button')!.getAttribute('aria-pressed'), 'true');
  await click('button');
  assert.equal(container.querySelector('button')!.getAttribute('aria-pressed'), 'false');
});

test('header news waits for session restoration before requesting public data through the session client', async () => {
  let calls = 0;
  mock.method(api, 'getPhilosophyNews', async () => {
    calls++;
    return {
      items: [{ title: 'Философский семинар: внимание и понимание', url: 'https://iphras.ru/' }],
      source: 'Институт философии РАН',
      sourceUrl: 'https://iphras.ru/',
      fetchedAt: new Date().toISOString(),
      stale: false,
    };
  });
  function NewsFixture() {
    const [loading, setLoading] = useState(true);
    return h(
      AppContext.Provider,
      { value: { ...context, loading } },
      h(PhilosophyNews, { compact: true }),
      h('button', { onClick: () => setLoading(false) }, 'Завершить восстановление сессии'),
    );
  }
  await mount(h(NewsFixture));
  assert.equal(calls, 0);
  await act(async () =>
    [...container.querySelectorAll('button')]
      .find((b) => b.textContent === 'Завершить восстановление сессии')!
      .click(),
  );
  assert.equal(calls, 1);
  assert.match(container.textContent!, /Философский семинар/);
});

function AvatarFixture() {
  const [user, updateUser] = useState<AccountUser>(context.user);
  return h(
    AppContext.Provider,
    { value: { ...context, user, updateUser } },
    h(AvatarSettings),
    h('div', { id: 'current-avatar' }, h(Avatar, { name: user.username, src: user.avatar_url })),
  );
}
test('avatar preview stays local, retry keeps the file, and saving/removing updates the account', async () => {
  mock.method(URL, 'createObjectURL', () => 'blob:local-preview');
  mock.method(URL, 'revokeObjectURL', () => {});
  mock.method(dom.window.HTMLCanvasElement.prototype, 'getContext', () => ({ drawImage() {} }) as never);
  mock.method(dom.window.HTMLCanvasElement.prototype, 'toBlob', (callback: BlobCallback) =>
    callback(new Blob(['cropped-pixels'], { type: 'image/webp' })),
  );
  let fail = true;
  let sent: File | null = null;
  mock.method(api, 'uploadAvatar', async (file: File) => {
    sent = file;
    if (fail) throw Error('Нет сети');
    return { ...context.user, avatar_url: '/api/avatars/1/test-version' };
  });
  mock.method(api, 'removeAvatar', async () => ({ ...context.user, avatar_url: null }));
  await mount(h(AvatarFixture));
  const file = new dom.window.File(['fake-pixels'], 'photo.png', { type: 'image/png' });
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
  assert.equal(sent, null);
  assert.ok(container.querySelector('dialog[open]'));
  const apply = [...container.querySelectorAll('button')].find((button) =>
    button.textContent?.includes('Применить обрезку'),
  )!;
  await act(async () => apply.click());
  assert.equal(container.querySelector('dialog[open]'), null);
  assert.equal(container.querySelector('.avatar-preview img')?.getAttribute('src'), 'blob:local-preview');
  assert.equal(container.querySelector('#current-avatar img'), null);
  const submit = () =>
    act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
    });
  await submit();
  assert.match(container.textContent!, /Нет сети/);
  assert.match(container.textContent!, /avatar.webp/);
  fail = false;
  await submit();
  assert.notEqual(sent, file);
  assert.equal((sent as File | null)?.type, 'image/webp');
  assert.equal(
    container.querySelector('#current-avatar img')?.getAttribute('src'),
    '/api/avatars/1/test-version',
  );
  assert.match(container.textContent!, /Аватарка обновлена/);
  const remove = [...container.querySelectorAll('button')].find((button) =>
    button.textContent?.includes('Убрать аватарку'),
  )!;
  await act(async () => remove.click());
  assert.equal(container.querySelector('#current-avatar img'), null);
  assert.match(container.textContent!, /Аватарка удалена/);
});

test('avatar picker rejects invalid files and broken images fall back to initials', async () => {
  await mount(h(AvatarFixture));
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  for (const file of [
    new dom.window.File(['<svg/>'], 'unsafe.svg', { type: 'image/svg+xml' }),
    new dom.window.File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' }),
  ]) {
    await act(async () => {
      Object.defineProperty(input, 'files', { configurable: true, value: [file] });
      input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    });
    assert.ok(container.querySelector('[role="alert"]'));
    assert.equal(container.querySelector('.avatar-preview img'), null);
  }
  await act(async () => root.render(h(Avatar, { name: 'Алина', src: '/broken-image' })));
  await act(async () => container.querySelector('img')!.dispatchEvent(new dom.window.Event('error')));
  assert.equal(container.textContent, 'А');
  await act(async () => root.render(h(Avatar, { name: 'Алина', src: '/new-image' })));
  assert.equal(container.querySelector('img')?.getAttribute('src'), '/new-image');
});
