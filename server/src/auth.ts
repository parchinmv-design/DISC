import { randomBytes } from 'node:crypto';
import { readFile, writeFile, chmod } from 'node:fs/promises';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import type { Express, Request, RequestHandler } from 'express';
import type { AccountUser, AuthResponse, User } from '../../shared/types.js';
import type { Database } from './db.js';
import { HttpError, content, route } from './http.js';
import type { AccountService } from './accounts.js';
import { emailSchema, passwordSchema } from './account-input.js';
import type { RegistrationService } from './registration.js';
import { assertAllowed } from './access.js';

declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}
export async function secretFromEnvironment(secretFile: string): Promise<string> {
  if (process.env.JWT_SECRET) {
    if (process.env.JWT_SECRET.length < 32 || /REPLACE_|<|>/i.test(process.env.JWT_SECRET))
      throw new Error('JWT_SECRET должен содержать не менее 32 символов.');
    return process.env.JWT_SECRET;
  }
  if (process.env.NODE_ENV === 'production') throw new Error('Для production задайте JWT_SECRET.');
  try {
    return (await readFile(secretFile, 'utf8')).trim();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    const secret = randomBytes(48).toString('hex');
    try {
      await writeFile(secretFile, secret, { flag: 'wx', mode: 0o600 });
    } catch (writeError) {
      if ((writeError as NodeJS.ErrnoException).code !== 'EEXIST') throw writeError;
    }
    await chmod(secretFile, 0o600);
    return (await readFile(secretFile, 'utf8')).trim();
  }
}
export async function tokenUser(
  token: string,
  db: Database,
  secret: string,
  now = Date.now(),
): Promise<User> {
  try {
    const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });
    if (
      typeof decoded === 'string' ||
      !Number.isSafeInteger(decoded.id) ||
      decoded.id <= 0 ||
      typeof decoded.exp !== 'number'
    )
      throw new Error();
    const user = await db.get<User>('SELECT id, username, role, created_at FROM users WHERE id = ?', [
      decoded.id,
    ]);
    if (!user) throw new Error();
    await assertAllowed(db, user.id, now);
    return user;
  } catch (error) {
    if (error instanceof Error && 'code' in error) throw error;
    throw new HttpError(401, 'Сессия истекла. Войдите снова.');
  }
}
export function configureAuth(
  app: Express,
  db: Database,
  secret: string,
  accounts: AccountService,
  registrationService: RegistrationService,
  allowUnverifiedRegistration = false,
  now: () => number = Date.now,
) {
  const optional: RequestHandler = (req, _res, next) => {
    const header = req.headers.authorization;
    if (!header) return next();
    if (!header.startsWith('Bearer ') || header.length <= 7)
      return next(new HttpError(401, 'Войдите в аккаунт.'));
    void tokenUser(header.slice(7), db, secret, now())
      .then((user) => {
        req.user = user;
        if (
          req.method === 'POST' &&
          /^\/api\/(objects(?:\/\d+\/(?:react|reflexions))?|reflexions\/\d+\/react|chronicles\/\d+\/vote)$/.test(
            req.path,
          )
        )
          return assertAllowed(db, user.id, now(), true).then(() => next());
        next();
      })
      .catch(next);
  };
  const required: RequestHandler = (req, res, next) =>
    optional(req, res, (error) => {
      if (error) return next(error);
      return req.user ? next() : next(new HttpError(401, 'Войдите в аккаунт.'));
    });
  const registration = z
    .object({ email: emailSchema, username: content(30).min(3), password: passwordSchema })
    .strict();
  const login = z.union([
    z.object({ email: emailSchema, password: passwordSchema }).strict(),
    z.object({ username: z.string().min(3).max(30), password: passwordSchema }).strict(),
  ]);
  const response = async (user: AccountUser): Promise<AuthResponse> => {
    await assertAllowed(db, user.id, now());
    return { user, token: jwt.sign({ id: user.id }, secret, { expiresIn: '7d', algorithm: 'HS256' }) };
  };
  app.post(
    '/api/auth/register',
    route(async (req, res) => {
      const { email, username, password } = registration.parse(req.body);
      if (allowUnverifiedRegistration) {
        res.status(201).json(await response(await accounts.register(username, email, password)));
        return;
      }
      if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72)
        throw new HttpError(400, 'Используйте пароль от 8 символов, до 72 байт.', 'PASSWORD_LENGTH');
      res.status(202).json(await registrationService.start(email, username, password));
    }),
  );
  app.post(
    '/api/auth/verify-email',
    route(async (req, res) => {
      const input = z
        .object({ challengeId: z.string().uuid(), code: z.string().regex(/^\d{6}$/) })
        .strict()
        .parse(req.body);
      res.status(201).json(await response(await registrationService.verify(input.challengeId, input.code)));
    }),
  );
  app.post(
    '/api/auth/resend-code',
    route(async (req, res) => {
      const input = z.object({ challengeId: z.string().uuid() }).strict().parse(req.body);
      res.json(await registrationService.resend(input.challengeId));
    }),
  );
  app.post(
    '/api/auth/login',
    route(async (req, res) => {
      const { password, ...identity } = login.parse(req.body);
      res.json(await response(await accounts.login(identity, password)));
    }),
  );
  app.get(
    '/api/auth/me',
    required,
    route(async (req, res) => res.json(await accounts.get(currentUser(req).id))),
  );
  return { optional, required };
}
export function currentUser(req: Request): User {
  if (!req.user) throw new HttpError(401, 'Войдите в аккаунт.');
  return req.user;
}
