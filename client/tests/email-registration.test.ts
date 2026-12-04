import assert from 'node:assert/strict';
import { after, afterEach, mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { api } from '../src/api.ts';
import type { AuthResponse, RegistrationChallenge } from '../../shared/types.ts';

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'https://xid.test/',
  pretendToBeVisual: true,
});
const globals = {
  window: dom.window,
  document: dom.window.document,
  navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement,
  HTMLInputElement: dom.window.HTMLInputElement,
  IS_REACT_ACT_ENVIRONMENT: true,
};
const original = new Map(
  Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
);
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
const { act, createElement: h, StrictMode } = await import('react');
const { createRoot } = await import('react-dom/client');
const { AppContext } = await import('../src/app-context.ts');
const { default: AuthModal } = await import('../src/components/AuthModal.tsx');
let root: ReturnType<typeof createRoot> | undefined;
let container: HTMLDivElement;
let authenticated: AuthResponse[] = [];
let closed = 0;
const pending: RegistrationChallenge = {
  verificationRequired: true,
  challengeId: 'test-uuid',
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  resendAt: new Date(Date.now() - 1).toISOString(),
};
async function mount() {
  authenticated = [];
  closed = 0;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      h(
        StrictMode,
        null,
        h(
          AppContext.Provider,
          {
            value: {
              user: null,
              loading: false,
              socket: null,
              updateUser: () => {},
              authenticate: (response) => authenticated.push(response),
              logout: () => {},
              requireAuth: () => false,
              openAuth: () => {},
              notify: () => {},
            },
          },
          h(AuthModal, {
            mode: 'register',
            onClose: () => {
              closed++;
            },
            onModeChange: () => {},
          }),
        ),
      ),
    ),
  );
}
async function fill(id: string, value: string) {
  await act(async () => {
    const input = container.querySelector<HTMLInputElement>(id)!;
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}
async function submit() {
  await act(async () =>
    container
      .querySelector('form')!
      .dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })),
  );
}
async function registration() {
  await fill('#auth-email', 'owner@example.test');
  await fill('#auth-username', 'Наблюдатель');
  await fill('#auth-password', 'test-password-123');
  await submit();
}
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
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
test('email registration never signs in before verification, keeps a failed code for retry, and authenticates only after success', async () => {
  let fail = true;
  mock.method(api, 'register', async () => pending);
  const verify = mock.method(api, 'verifyEmail', async () => {
    if (fail) throw Error('Неверный код');
    return {
      token: 'verified',
      user: {
        id: 1,
        username: 'Наблюдатель',
        role: 'newcomer',
        created_at: '2026-10-30T00:00:00Z',
        email: 'owner@example.test',
        bio: '',
        username_changed_at: null,
        next_username_change_at: '2026-11-29T00:00:00Z',
      },
    } as AuthResponse;
  });
  await mount();
  await registration();
  assert.equal(authenticated.length, 0);
  assert.equal(closed, 0);
  assert.equal(container.querySelector('#auth-password'), null);
  assert.equal(document.activeElement, container.querySelector('#auth-code'));
  await fill('#auth-code', '123456');
  await submit();
  assert.match(container.textContent!, /Неверный код/);
  assert.equal(container.querySelector<HTMLInputElement>('#auth-code')!.value, '123456');
  assert.equal(authenticated.length, 0);
  fail = false;
  await submit();
  assert.equal(authenticated[0]!.token, 'verified');
  assert.equal(closed, 1);
  assert.deepEqual(verify.mock.calls[0]!.arguments, ['test-uuid', '123456']);
});
test('failed code delivery keeps registration fields and does not show a successful verification screen', async () => {
  mock.method(api, 'register', async () => {
    throw Error('Почта временно недоступна');
  });
  await mount();
  await registration();
  assert.match(container.textContent!, /Почта временно недоступна/);
  assert.equal(container.querySelector<HTMLInputElement>('#auth-email')!.value, 'owner@example.test');
  assert.equal(container.querySelector<HTMLInputElement>('#auth-password')!.value, 'test-password-123');
  assert.equal(container.querySelector('#auth-code'), null);
  assert.equal(authenticated.length, 0);
  assert.equal(closed, 0);
});
