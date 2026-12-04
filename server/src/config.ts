import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SmtpConfiguration } from './mail.js';

export function loadEnvironment() {
  const path = resolve(process.env.ENV_FILE || '../.env');
  if (existsSync(path)) process.loadEnvFile(path);
}
export function runtimeConfig(env: NodeJS.ProcessEnv = process.env) {
  const production = env.NODE_ENV === 'production';
  const integer = (name: string, fallback: number) => {
    const value = Number(env[name] ?? fallback);
    if (!Number.isInteger(value) || value < 1 || value > 65535)
      throw new Error(`${name}: ожидается порт 1–65535.`);
    return value;
  };
  let publicOrigin: string | undefined;
  if (env.PUBLIC_URL) {
    const url = new URL(env.PUBLIC_URL);
    if (
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash ||
      !['http:', 'https:'].includes(url.protocol) ||
      (production && url.protocol !== 'https:')
    )
      throw new Error('PUBLIC_URL должен быть HTTPS-адресом сайта без пути и учётных данных.');
    publicOrigin = url.origin;
  }
  if (production && !publicOrigin) throw new Error('Production требует PUBLIC_URL.');
  if (env.DATABASE_URL && !/^postgres(?:ql)?:\/\//.test(env.DATABASE_URL))
    throw new Error('DATABASE_URL должен указывать на PostgreSQL.');
  if (production && !env.DATABASE_URL) throw new Error('Production требует DATABASE_URL PostgreSQL.');
  const smtpValues = [env.SMTP_HOST, env.SMTP_USER, env.SMTP_PASSWORD, env.SMTP_FROM];
  let smtp: SmtpConfiguration | undefined;
  if (smtpValues.some(Boolean)) {
    if (!smtpValues.every(Boolean))
      throw new Error('Укажите все SMTP_HOST, SMTP_USER, SMTP_PASSWORD, SMTP_FROM.');
    if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(env.SMTP_FROM!))
      throw new Error('SMTP_FROM: ожидается адрес почты.');
    const port = integer('SMTP_PORT', 465);
    if (![465, 587].includes(port)) throw new Error('SMTP_PORT: используйте 465 (TLS) или 587 (STARTTLS).');
    smtp = {
      host: env.SMTP_HOST!,
      port,
      user: env.SMTP_USER!,
      password: env.SMTP_PASSWORD!,
      from: env.SMTP_FROM!,
    };
  }
  if (production && !smtp) throw new Error('Production требует настроенную исходящую почту SMTP.');
  return {
    production,
    dbPath: env.DATABASE_URL || resolve(env.DB_PATH || 'disc.db'),
    port: integer('PORT', 3001),
    host: env.HOST || '127.0.0.1',
    staticDir: production ? resolve(env.CLIENT_DIST || '../client/dist') : undefined,
    allowedOrigin: env.CLIENT_ORIGIN || publicOrigin,
    trustProxy: env.TRUST_PROXY?.split(',').map((value) => value.trim()),
    smtp,
  };
}
