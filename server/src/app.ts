import express, { type ErrorRequestHandler } from 'express';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { access } from 'node:fs/promises';
import { Server } from 'socket.io';
import { rateLimit } from 'express-rate-limit';
import { ZodError } from 'zod';
import jwt from 'jsonwebtoken';
import { Database } from './db.js';
import { configureAuth, tokenUser } from './auth.js';
import { configureObjects } from './objects.js';
import { configureProfiles } from './profiles.js';
import { configureDialogs, userRoom } from './dialogs.js';
import { HttpError } from './http.js';
import { DatabaseAccountStore, DatabaseInvitationStore, DatabaseSettingsStore } from './account-store.js';
import { AccountService } from './accounts.js';
import { SettingsService } from './settings.js';
import { InvitationService } from './invitations.js';
import { configureMe } from './me.js';
import { configureLibrary } from './library.js';
import { configureAvatars, DatabaseAvatarStore } from './avatars.js';
import { ChronicleService, configureChronicles } from './chronicles.js';
import { DatabaseChronicleStore } from './chronicle-store.js';
import { RegistrationService } from './registration.js';
import type { VerificationMailer } from './mail.js';
import { configureAdminAuth } from './admin-auth.js';
import { configureAdmin } from './admin.js';
import { assertAllowed } from './access.js';
import { configurePhilosophyNews } from './philosophy-news.js';

export interface ApplicationOptions {
  dbPath: string;
  jwtSecret: string;
  allowedOrigin?: string;
  staticDir?: string;
  now?: () => number;
  mailer?: VerificationMailer;
  /** Explicit opt-in for isolated legacy test fixtures; never enabled by the runtime entry point. */
  allowUnverifiedRegistration?: boolean;
  trustProxy?: string | string[];
  production?: boolean;
}
export async function createApplication(options: ApplicationOptions) {
  if (options.production && options.allowUnverifiedRegistration)
    throw new Error('Production requires email verification.');
  const staticDir = options.staticDir ? resolve(options.staticDir) : undefined;
  if (staticDir) {
    try {
      await access(resolve(staticDir, 'index.html'));
    } catch {
      throw new Error(
        `Не найдена сборка клиента: ${resolve(staticDir, 'index.html')}. Выполните npm run build или задайте CLIENT_DIST.`,
      );
    }
  }
  const db = await Database.open(options.dbPath);
  const app = express();
  app.disable('x-powered-by');
  if (options.trustProxy) app.set('trust proxy', options.trustProxy);
  const server = createServer(app);
  // Same-origin browser transport by default. A separately hosted frontend must opt in.
  const io = new Server(server, {
    maxHttpBufferSize: 32_768,
    ...(options.allowedOrigin ? { cors: { origin: options.allowedOrigin, methods: ['GET', 'POST'] } } : {}),
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      if (!origin) return callback(null, true);
      try {
        const sameHost = new URL(origin).host === req.headers.host;
        callback(null, sameHost || origin === options.allowedOrigin);
      } catch {
        callback(null, false);
      }
    },
  });
  io.use((socket, next) => {
    const token: unknown = socket.handshake.auth.token;
    if (token === undefined || token === null || token === '') return next();
    if (typeof token !== 'string') return next(new Error('Войдите в аккаунт.'));
    void tokenUser(token, db, options.jwtSecret, (options.now ?? Date.now)())
      .then((user) => {
        socket.data.user = user;
        socket.data.expiresAt = (jwt.decode(token) as jwt.JwtPayload).exp! * 1000;
        next();
      })
      .catch(() => next(new Error('Сессия истекла. Войдите снова.')));
  });
  io.on('connection', (socket) => {
    if (socket.data.user) {
      void db
        .transaction(async () => {
          await assertAllowed(db, socket.data.user.id, (options.now ?? Date.now)());
          if (socket.connected) await socket.join(userRoom(socket.data.user.id));
        })
        .catch(() => socket.disconnect(true));
      const expiry = setTimeout(
        () => socket.disconnect(true),
        Math.max(0, socket.data.expiresAt - Date.now()),
      );
      expiry.unref();
      socket.once('disconnect', () => clearTimeout(expiry));
    }
  });
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (options.production)
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
      );
    next();
  });
  const allowedOrigin = options.allowedOrigin;
  if (allowedOrigin)
    app.use((req, res, next) => {
      if (req.headers.origin === allowedOrigin) {
        res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      }
      if (req.method === 'OPTIONS') return void res.sendStatus(204);
      next();
    });
  app.use(
    '/api',
    (_req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      next();
    },
    rateLimit({
      windowMs: 60_000,
      limit: 240,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: 'Слишком много запросов. Попробуйте через минуту.' },
    }),
  );
  app.use(
    '/api/auth',
    rateLimit({
      windowMs: 15 * 60_000,
      limit: 50,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skipSuccessfulRequests: true,
      message: { error: 'Слишком много попыток входа. Попробуйте позже.' },
    }),
  );
  app.use(
    ['/api/auth/register', '/api/auth/resend-code', '/api/me/email'],
    rateLimit({
      windowMs: 15 * 60_000,
      limit: 10,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skip: () => options.allowUnverifiedRegistration === true,
      message: { error: 'Слишком много запросов кодов. Попробуйте позже.', code: 'MAIL_RATE_LIMIT' },
    }),
  );
  app.use(express.json({ limit: '64kb' }));
  const now = options.now ?? Date.now;
  const accounts = new AccountService(new DatabaseAccountStore(db), now);
  const settings = new SettingsService(new DatabaseSettingsStore(db), now);
  const invitations = new InvitationService(new DatabaseInvitationStore(db), settings, now);
  const registration = new RegistrationService(db, accounts, options.jwtSecret, options.mailer, now);
  const { optional, required } = configureAuth(
    app,
    db,
    options.jwtSecret,
    accounts,
    registration,
    options.allowUnverifiedRegistration,
    now,
  );
  app.get('/api/health', routeHealth);
  const adminGuard = configureAdminAuth(app, db, required, now, options.production === true);
  configureAdmin(app, db, io, adminGuard, required, now);
  async function routeHealth(_req: express.Request, res: express.Response) {
    try {
      await db.get('SELECT 1 AS ready');
      res.setHeader('Cache-Control', 'no-store');
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'unavailable' });
    }
  }
  const chronicles = new ChronicleService(new DatabaseChronicleStore(db), now);
  configureChronicles(app, chronicles, io, optional, required, adminGuard, db);
  configureMe(app, required, accounts, settings, registration, options.allowUnverifiedRegistration);
  configureAvatars(app, required, accounts, new DatabaseAvatarStore(db));
  configureLibrary(app, db, required);
  configureObjects(app, db, io, optional, required, now);
  configureProfiles(app, db, optional, settings, invitations);
  configureDialogs(app, db, io, required, invitations, now);
  app.get('/api/daily-prompt', (_req, res) => {
    const prompts = [
      'Что сегодня привлекло ваше внимание?',
      'Какой привычный предмет вы сегодня увидели иначе?',
      'Где вы заметили тишину?',
      'Что в последнем разговоре осталось с вами?',
      'Как выглядит время, когда вы никуда не спешите?',
      'Какая маленькая деталь изменила ваш день?',
      'Что вы захотели сохранить в памяти?',
    ];
    const now = new Date();
    res.json({
      prompt: prompts[Math.floor(now.getTime() / 86_400_000) % prompts.length],
      date: now.toISOString().slice(0, 10),
    });
  });
  configurePhilosophyNews(app);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Страница не найдена.')));
  if (staticDir) {
    app.use(
      express.static(staticDir, {
        dotfiles: 'deny',
        setHeaders(res, path) {
          res.setHeader(
            'Cache-Control',
            /[\\/]assets[\\/]/.test(path) ? 'public,max-age=31536000,immutable' : 'no-cache',
          );
        },
      }),
    );
    app.get('*', (_req, res, next) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(resolve(staticDir, 'index.html'), (error) => {
        if (error) next(error);
      });
    });
  }
  const errors: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (error instanceof ZodError)
      return void res
        .status(400)
        .json({ error: 'Проверьте заполненные поля: неверный формат или длина значения.' });
    if (error instanceof HttpError)
      return void res
        .status(error.status)
        .json({ error: error.message, ...(error.code ? { code: error.code } : {}), ...error.details });
    if (error && typeof error === 'object' && 'type' in error) {
      if (error.type === 'entity.parse.failed')
        return void res.status(400).json({ error: 'Некорректный JSON в запросе.' });
      if (error.type === 'entity.too.large')
        return void res.status(413).json({ error: 'Запрос слишком большой.' });
      if (error.type === 'encoding.unsupported')
        return void res
          .status(415)
          .json({ error: 'Сжатые загрузки не поддерживаются. Отправьте исходный файл.' });
    }
    console.error(
      'Ошибка сервера:',
      error && typeof error === 'object' && 'code' in error ? String(error.code) : 'INTERNAL_ERROR',
    );
    res.status(500).json({ error: 'Не удалось выполнить запрос. Попробуйте позже.' });
  };
  app.use(errors);
  await chronicles.tick();
  let ticking: Promise<void> | undefined;
  const timer = setInterval(() => {
    if (ticking) return;
    ticking = chronicles
      .tick()
      .then((changed) => {
        if (changed) io.emit('chronicle_update');
      })
      .catch(() => console.error('Не удалось обновить хроники. Повторная попытка через 15 секунд.'))
      .finally(() => {
        ticking = undefined;
      });
  }, 15_000);
  timer.unref();
  let closing: Promise<void> | undefined;
  function close() {
    return (closing ??= shutdown());
  }
  async function shutdown() {
    clearInterval(timer);
    await ticking;
    await new Promise<void>((resolve) => io.close(() => resolve()));
    if (server.listening)
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    await db.close();
  }
  return { app, server, io, db, close, chronicles };
}
