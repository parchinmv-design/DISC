import type { Express, RequestHandler } from 'express';
import type { Server } from 'socket.io';
import { z } from 'zod';
import type { DialogRequest, Message, User } from '../../shared/types.js';
import type { Database } from './db.js';
import { currentUser } from './auth.js';
import { content, HttpError, id, positiveId, route, serialize } from './http.js';
import type { InvitationService } from './invitations.js';
import { avatarUrl } from './avatar-url.js';
import { assertAllowed } from './access.js';

export const userRoom = (userId: number): string => `user:${userId}`;
export async function requireUser(db: Database, userId: number): Promise<User> {
  const user = await db.get<User & { avatar_version: string | null }>(
    'SELECT id, username, role, created_at, avatar_version FROM users WHERE id = ?',
    [userId],
  );
  if (!user) throw new HttpError(404, 'Пользователь не найден.');
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    created_at: user.created_at,
    avatar_url: avatarUrl(user.id, user.avatar_version),
  };
}
const pairCondition = '((from_user_id = ? AND to_user_id = ?) OR (from_user_id = ? AND to_user_id = ?))';
async function accepted(db: Database, from: number, to: number): Promise<void> {
  await requireUser(db, to);
  if (from === to) throw new HttpError(400, 'Выберите другого собеседника.');
  const row = await db.get(`SELECT id FROM dialog_requests WHERE ${pairCondition} AND status = 'accepted'`, [
    from,
    to,
    to,
    from,
  ]);
  if (!row) throw new HttpError(403, 'Переписка доступна после принятия запроса на диалог.');
}
export function configureDialogs(
  app: Express,
  db: Database,
  io: Server,
  required: RequestHandler,
  invitations: InvitationService,
  now: () => number = Date.now,
) {
  app.post(
    '/api/dialog-requests',
    required,
    route(async (req, res) => {
      const user = currentUser(req);
      const { targetUserId } = z.object({ targetUserId: positiveId }).strict().parse(req.body);
      if (targetUserId === user.id) throw new HttpError(400, 'Выберите другого собеседника.');
      await requireUser(db, targetUserId);
      const requestId = await invitations.create(user.id, targetUserId);
      io.to(userRoom(targetUserId)).emit('new_dialog_request', {
        id: requestId,
        from_user_id: user.id,
        to_user_id: targetUserId,
      });
      res.status(201).json({ id: requestId, message: 'Запрос отправлен.' });
    }),
  );
  app.get(
    '/api/dialog-requests/incoming',
    required,
    route(async (req, res) => {
      const rows = await db.all<DialogRequest & { from_avatar_version: string | null }>(
        `SELECT dr.*, u.username AS from_username, u.role AS from_role, u.avatar_version AS from_avatar_version FROM dialog_requests dr JOIN users u ON u.id = dr.from_user_id WHERE dr.to_user_id = ? AND dr.status = 'pending' ORDER BY dr.created_at DESC, dr.id DESC`,
        [currentUser(req).id],
      );
      res.json(
        rows.map(({ from_avatar_version, ...row }) => ({
          ...row,
          from_avatar_url: avatarUrl(row.from_user_id, from_avatar_version),
        })),
      );
    }),
  );
  for (const [action, status] of [
    ['accept', 'accepted'],
    ['reject', 'rejected'],
  ] as const) {
    app.post(
      `/api/dialog-requests/:id/${action}`,
      required,
      route(async (req, res) => {
        const requestId = id(req.params.id);
        const user = currentUser(req);
        const row = await serialize(() =>
          db.transaction(async () => {
            await assertAllowed(db, user.id, now());
            const dialog = await db.get<DialogRequest>('SELECT * FROM dialog_requests WHERE id = ?', [
              requestId,
            ]);
            if (!dialog) throw new HttpError(404, 'Запрос не найден.');
            if (dialog.to_user_id !== user.id)
              throw new HttpError(403, 'Ответить на запрос может только его получатель.');
            if (dialog.status !== 'pending') throw new HttpError(409, 'На этот запрос уже ответили.');
            await db.run('UPDATE dialog_requests SET status = ? WHERE id = ? AND status = ?', [
              status,
              requestId,
              'pending',
            ]);
            return dialog;
          }),
        );
        io.to(userRoom(row.from_user_id)).to(userRoom(row.to_user_id)).emit('dialog_update', {
          id: requestId,
          status,
          from_user_id: row.from_user_id,
          to_user_id: row.to_user_id,
        });
        res.json({ message: status === 'accepted' ? 'Запрос принят.' : 'Запрос отклонён.' });
      }),
    );
  }
  app.post(
    '/api/messages',
    required,
    route(async (req, res) => {
      const user = currentUser(req);
      const input = z
        .object({ toUserId: positiveId, content: content(2000) })
        .strict()
        .parse(req.body);
      const result = await db.transaction(async () => {
        await assertAllowed(db, user.id, now());
        await accepted(db, user.id, input.toUserId);
        return db.run('INSERT INTO messages (from_user_id, to_user_id, content) VALUES (?, ?, ?)', [
          user.id,
          input.toUserId,
          input.content,
        ]);
      });
      const message = await db.get<Message>('SELECT * FROM messages WHERE id = ?', [result.lastID]);
      io.to(userRoom(user.id)).to(userRoom(input.toUserId)).emit('new_message', message);
      res.status(201).json(message);
    }),
  );
  app.get(
    '/api/messages/:userId',
    required,
    route(async (req, res) => {
      const other = id(req.params.userId);
      const user = currentUser(req);
      await accepted(db, user.id, other);
      const rows = await db.all<Message>(
        `SELECT * FROM messages WHERE ${pairCondition} ORDER BY created_at ASC, id ASC`,
        [user.id, other, other, user.id],
      );
      res.json(rows);
    }),
  );
}
