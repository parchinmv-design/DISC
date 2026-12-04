import assert from 'node:assert/strict';
import test from 'node:test';
import { runtimeConfig } from '../src/config.js';
import { postgresParameters } from '../src/postgres.js';

test('production config requires PostgreSQL, HTTPS origin and complete SMTP without an insecure fallback', () => {
  assert.throws(() => runtimeConfig({ NODE_ENV: 'production' }), /PUBLIC_URL/);
  const env = {
    NODE_ENV: 'production',
    PUBLIC_URL: 'https://csid.site',
    DATABASE_URL: 'postgresql://xid@localhost/xid',
    SMTP_HOST: 'mail.spacemail.com',
    SMTP_USER: 'csid@csid.site',
    SMTP_PASSWORD: 'test-only',
    SMTP_FROM: 'csid@csid.site',
  };
  assert.equal(runtimeConfig(env).allowedOrigin, 'https://csid.site');
  assert.throws(() => runtimeConfig({ ...env, PUBLIC_URL: 'http://csid.site' }), /PUBLIC_URL/);
  assert.throws(() => runtimeConfig({ ...env, DATABASE_URL: 'file:sqlite.db' }), /PostgreSQL/);
  assert.throws(() => runtimeConfig({ ...env, SMTP_PASSWORD: undefined }), /SMTP/);
  assert.throws(() => runtimeConfig({ ...env, SMTP_PORT: '25' }), /SMTP_PORT/);
  assert.equal(runtimeConfig({}).dbPath.endsWith('disc.db'), true);
});
test('PostgreSQL bind markers leave SQL literals, identifiers and comments untouched', () => {
  assert.equal(
    postgresParameters(`SELECT '?',"?",a FROM t WHERE a=? AND b=? -- ?\n /* ? */ AND c=?`),
    `SELECT '?',"?",a FROM t WHERE a=$1 AND b=$2 -- ?\n /* ? */ AND c=$3`,
  );
});
