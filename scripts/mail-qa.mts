/** Manual loopback-only browser check. Real SMTP; isolated PostgreSQL schema, removed on shutdown. */
import { resolve } from 'node:path';
import { createApplication } from '../server/test/application-fixture.js';
import { runtimeConfig } from '../server/src/config.js';
import { smtpMailer } from '../server/src/mail.js';
process.loadEnvFile(resolve('.env'));
if (!process.env.TEST_DATABASE_URL) throw new Error('Set a dedicated TEST_DATABASE_URL.');
const config = runtimeConfig();
if (!config.smtp) throw new Error('Set SMTP.');
const service = await createApplication({
  dbPath: ':memory:',
  jwtSecret: 'isolated-manual-test-secret-replace-with-random',
  production: true,
  staticDir: resolve('client/dist'),
  mailer: smtpMailer(config.smtp),
});
service.server.listen(4314, '127.0.0.1', () => console.log('Manual email QA ready: http://127.0.0.1:4314'));
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => void service.close().then(() => process.exit(0)));
process.stdin.on('data', (data) => {
  if (data.toString().trim() === 'stop') void service.close().then(() => process.exit(0));
});
