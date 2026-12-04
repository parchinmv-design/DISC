import { createHash, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Express, Request, RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { Database } from './db.js';
import { currentUser } from './auth.js';
import { requireOwner } from './access.js';
import { HttpError, route } from './http.js';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const cookieName = 'csid_admin';
const lifetime = 30 * 60_000;
export async function audit(
  db: Database,
  actor: number,
  action: string,
  targetType: string,
  targetId: number | null,
  now: number,
  reason = '',
  metadata = {},
) {
  await db.run(
    'INSERT INTO admin_audit(id,actor_id,action,target_type,target_id,reason,metadata,created_at) VALUES(?,?,?,?,?,?,?,?)',
    [randomUUID(), actor, action, targetType, targetId, reason, JSON.stringify(metadata), now],
  );
}
export function configureAdminAuth(
  app: Express,
  db: Database,
  required: RequestHandler,
  now: () => number,
  production: boolean,
) {
  async function session(req: Request) {
    await requireOwner(db, currentUser(req).id);
    const token = req.headers.cookie
      ?.split(';')
      .map((v) => v.trim())
      .find((v) => v.startsWith(cookieName + '='))
      ?.slice(cookieName.length + 1);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return undefined;
    return db.get<{ expires_at: number }>(
      'SELECT expires_at FROM admin_sessions WHERE token_hash=? AND user_id=? AND bearer_hash=? AND expires_at>?',
      [hash(token), currentUser(req).id, hash(req.headers.authorization ?? ''), now()],
    );
  }
  const cookie = { httpOnly: true, secure: production, sameSite: 'strict' as const, path: '/api/admin' };
  app.get(
    '/api/admin/access',
    required,
    route(async (req, res) => {
      const active = await session(req);
      res.json({ unlocked: Boolean(active), expiresAt: active?.expires_at ?? null });
    }),
  );
  app.post(
    '/api/admin/unlock',
    required,
    rateLimit({
      windowMs: 15 * 60_000,
      limit: 5,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skipSuccessfulRequests: true,
      message: { error: 'Слишком много попыток. Попробуйте позже.' },
    }),
    route(async (req, res) => {
      await requireOwner(db, currentUser(req).id);
      const { password } = z
        .object({ password: z.string().min(1).max(200) })
        .strict()
        .parse(req.body);
      const account = await db.get<{ password: string }>('SELECT password FROM users WHERE id=?', [
        currentUser(req).id,
      ]);
      if (!account || !(await bcrypt.compare(password, account.password)))
        throw new HttpError(403, 'Неверный текущий пароль.', 'ADMIN_PASSWORD');
      const token = randomBytes(32).toString('hex');
      const expiresAt = now() + lifetime;
      await db.transaction(async () => {
        await requireOwner(db, currentUser(req).id);
        await db.run('DELETE FROM admin_sessions WHERE user_id=? OR expires_at<=?', [
          currentUser(req).id,
          now(),
        ]);
        await db.run(
          'INSERT INTO admin_sessions(token_hash,user_id,bearer_hash,expires_at) VALUES(?,?,?,?)',
          [hash(token), currentUser(req).id, hash(req.headers.authorization ?? ''), expiresAt],
        );
        await audit(db, currentUser(req).id, 'admin.unlock', 'account', currentUser(req).id, now());
      });
      res.cookie(cookieName, token, { ...cookie, maxAge: lifetime }).json({ unlocked: true, expiresAt });
    }),
  );
  app.post(
    '/api/admin/lock',
    required,
    route(async (req, res) => {
      await requireOwner(db, currentUser(req).id);
      await db.run('DELETE FROM admin_sessions WHERE user_id=?', [currentUser(req).id]);
      res.clearCookie(cookieName, cookie).json({ unlocked: false, expiresAt: null });
    }),
  );
  const guard: RequestHandler = (req, res, next) =>
    required(req, res, (error) => {
      if (error) return next(error);
      void session(req)
        .then((active) => {
          if (!active)
            throw new HttpError(403, 'Подтвердите пароль для входа в админку.', 'ADMIN_UNLOCK_REQUIRED');
          next();
        })
        .catch(next);
    });
  return guard;
}
