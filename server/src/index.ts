import { resolve } from 'node:path';
import { createApplication } from './app.js';
import { secretFromEnvironment } from './auth.js';
import { loadEnvironment, runtimeConfig } from './config.js';
import { smtpMailer } from './mail.js';

loadEnvironment();
const config = runtimeConfig();
const jwtSecret = await secretFromEnvironment(resolve('.dev-jwt-secret'));
const service = await createApplication({
  ...config,
  jwtSecret,
  mailer: config.smtp ? smtpMailer(config.smtp) : undefined,
});
service.server.on('error', (error) => {
  console.error('Не удалось запустить сервер:', error.message);
  process.exitCode = 1;
  void service.close();
});
service.server.listen(config.port, config.host, () =>
  console.log(`CSID API: http://${config.host}:${config.port}`),
);
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    const deadline = setTimeout(() => process.exit(1), 25_000);
    deadline.unref();
    void service.close().then(() => process.exit(0));
  });
