import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readResponse, ApiError } from '../src/http.ts';
test('an unauthorized request yields a typed error without navigation side effects', async () => {
  await assert.rejects(
    readResponse(new Response(JSON.stringify({ error: 'Нужно войти' }), { status: 401 })),
    (error: unknown) => error instanceof ApiError && error.status === 401 && error.message === 'Нужно войти',
  );
});
test('a broken upstream response produces a usable error instead of JSON parse exception', async () => {
  await assert.rejects(
    readResponse(new Response('<h1>Bad Gateway</h1>', { status: 502 })),
    (error: unknown) => error instanceof ApiError && error.status === 502,
  );
});
test('successful API payload remains intact', async () => {
  assert.deepEqual(
    await readResponse(new Response(JSON.stringify({ tags: ['внимание'], my_reaction: null }))),
    { tags: ['внимание'], my_reaction: null },
  );
});
