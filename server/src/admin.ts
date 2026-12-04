import { randomUUID } from 'node:crypto';
import type { Express, RequestHandler } from 'express';
import type { Server } from 'socket.io';
import { z } from 'zod';
import type { Database } from './db.js';
import { currentUser } from './auth.js';
import { requireOwner, restriction } from './access.js';
import { audit } from './admin-auth.js';
import { content, HttpError, id, route } from './http.js';
import { userRoom } from './dialogs.js';

const pagination = z.object({
  q: z.string().trim().max(100).default(''),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  status: z.enum(['open', 'resolved', 'dismissed', 'all']).default('open'),
});
const reason = content(500).min(3);
const removal = z.object({ confirmation: z.literal('УДАЛИТЬ'), reason }).strict();
const notFound = () => new HttpError(404, 'Объект не найден.');

export function configureAdmin(
  app: Express,
  db: Database,
  io: Server,
  guard: RequestHandler,
  required: RequestHandler,
  now: () => number,
) {
  // All privileged mutations and their audit entries commit together.
  const mutate = <T>(actor: number, work: () => Promise<T>) =>
    db.transaction(async () => {
      await requireOwner(db, actor);
      return work();
    });
  app.get(
    '/api/admin/overview',
    guard,
    route(async (_req, res) => {
      const since = new Date(now() - 7 * 86_400_000).toISOString();
      res.json(
        await db.get(
          `SELECT
      (SELECT COUNT(*) FROM users WHERE id NOT IN (SELECT publisher_id FROM chronicle_program)) AS users,
      (SELECT COUNT(*) FROM objects) AS objects,
      (SELECT COUNT(*) FROM reflexions WHERE removed=0) AS reflexions,
      (SELECT COUNT(*) FROM reports WHERE status='open') AS "openReports",
      (SELECT COUNT(*) FROM user_restrictions WHERE expires_at IS NULL OR expires_at>?) AS restricted,
      (SELECT COUNT(*) FROM users WHERE created_at>=?) AS "registrationsWeek",
      (SELECT COUNT(*) FROM objects WHERE created_at>=?) AS "objectsWeek",
      (SELECT COUNT(*) FROM reflexions WHERE removed=0 AND created_at>=?) AS "repliesWeek"`,
          [now(), since, since, since],
        ),
      );
    }),
  );
  const lists = {
    objects: {
      from: 'objects o JOIN users u ON u.id=o.author_id',
      fields: `o.id,o.title,o.author_id,u.username AS author_name,o.created_at,o.pinned,o.closed,(SELECT COUNT(*) FROM reflexions WHERE object_id=o.id AND removed=0) AS replies,EXISTS(SELECT 1 FROM chronicle_rounds WHERE object_id=o.id) AS chronicle`,
      search: 'o.title',
      order: 'o.id DESC',
    },
    reflexions: {
      from: 'reflexions r JOIN users u ON u.id=r.author_id JOIN objects o ON o.id=r.object_id',
      fields:
        'r.id,r.object_id,o.title AS object_title,r.author_id,u.username AS author_name,r.content,r.created_at,r.removed',
      search: 'r.content',
      order: 'r.id DESC',
    },
    users: {
      from: 'users u',
      fields: `u.id,u.username,u.created_at,EXISTS(SELECT 1 FROM site_owner WHERE user_id=u.id) AS is_owner,(SELECT COUNT(*) FROM objects WHERE author_id=u.id) AS observations,(SELECT COUNT(*) FROM reflexions WHERE author_id=u.id AND removed=0) AS replies`,
      search: 'u.username',
      order: 'u.id DESC',
    },
    reports: {
      from: 'reports r LEFT JOIN users u ON u.id=r.reporter_id',
      fields: `r.id,r.target_type,r.target_id,u.username AS reporter_name,r.reason,r.details,r.created_at,r.status,r.resolution,CASE r.target_type WHEN 'object' THEN (SELECT title FROM objects WHERE id=r.target_id) WHEN 'reflexion' THEN (SELECT content FROM reflexions WHERE id=r.target_id AND removed=0) ELSE (SELECT username FROM users WHERE id=r.target_id) END AS target_text,CASE WHEN r.target_type='object' THEN r.target_id WHEN r.target_type='reflexion' THEN (SELECT object_id FROM reflexions WHERE id=r.target_id) END AS object_id`,
      search: 'r.reason',
      order: 'r.created_at DESC,r.id',
    },
    audit: {
      from: 'admin_audit a JOIN users u ON u.id=a.actor_id',
      fields:
        'a.id,u.username AS actor_name,a.action,a.target_type,a.target_id,a.reason,a.metadata,a.created_at',
      search: 'a.action',
      order: 'a.created_at DESC,a.id',
    },
  };
  for (const [name, spec] of Object.entries(lists))
    app.get(
      '/api/admin/' + name,
      guard,
      route(async (req, res) => {
        const query = pagination.parse(req.query);
        const where: string[] = [];
        const params: (string | number)[] = [];
        if (query.q) {
          if (db.dialect === 'postgres') {
            where.push(`${spec.search} ILIKE ? ESCAPE '\\'`);
            params.push('%' + query.q.replace(/[\\%_]/g, '\\$&') + '%');
          } else {
            const key = spec.fields.split(',')[0]!;
            const rows = await db.all<{ id: number | string; text: string }>(
              `SELECT ${key} AS id,${spec.search} AS text FROM ${spec.from}`,
            );
            const fold = (v: string) => v.normalize('NFC').toLocaleLowerCase('ru');
            const ids = rows
              .filter((row) => fold(row.text ?? '').includes(fold(query.q)))
              .map((row) => row.id);
            where.push(`${key} IN (SELECT value FROM json_each(?))`);
            params.push(JSON.stringify(ids));
          }
        }
        if (name === 'reports' && query.status !== 'all') {
          where.push('r.status=?');
          params.push(query.status);
        }
        if (name === 'users') where.push('u.id NOT IN (SELECT publisher_id FROM chronicle_program)');
        const condition = where.length ? ' WHERE ' + where.join(' AND ') : '';
        const total = (await db.get<{ n: number }>(
          `SELECT COUNT(*) AS n FROM ${spec.from}${condition}`,
          params,
        ))!.n;
        const items = await db.all<Record<string, unknown>>(
          `SELECT ${spec.fields} FROM ${spec.from}${condition} ORDER BY ${spec.order} LIMIT ? OFFSET ?`,
          [...params, query.limit, query.offset],
        );
        if (name === 'users')
          for (const item of items) {
            item.is_owner = Boolean(item.is_owner);
            item.restriction = (await restriction(db, Number(item.id), now())) ?? null;
          }
        if (name === 'objects') for (const item of items) item.chronicle = Boolean(item.chronicle);
        res.json({ items, total, limit: query.limit, offset: query.offset });
      }),
    );
  app.patch(
    '/api/admin/objects/:id',
    guard,
    route(async (req, res) => {
      const target = id(req.params.id),
        actor = currentUser(req).id;
      const input = z
        .object({ pinned: z.boolean().optional(), closed: z.boolean().optional(), reason })
        .strict()
        .refine((v) => v.pinned !== undefined || v.closed !== undefined)
        .parse(req.body);
      await mutate(actor, async () => {
        if (!(await db.get('SELECT id FROM objects WHERE id=?', [target]))) throw notFound();
        for (const field of ['pinned', 'closed'] as const)
          if (input[field] !== undefined)
            await db.run(`UPDATE objects SET ${field}=? WHERE id=?`, [Number(input[field]), target]);
        await audit(db, actor, 'object.update', 'object', target, now(), input.reason, {
          pinned: input.pinned,
          closed: input.closed,
        });
      });
      io.emit('moderation_update', { object_id: target });
      res.json({ ok: true });
    }),
  );
  app.delete(
    '/api/admin/objects/:id',
    guard,
    route(async (req, res) => {
      const target = id(req.params.id),
        actor = currentUser(req).id,
        input = removal.parse(req.body);
      await mutate(actor, async () => {
        if (!(await db.get('SELECT id FROM objects WHERE id=?', [target]))) throw notFound();
        await db.run('UPDATE chronicle_rounds SET object_id=NULL WHERE object_id=?', [target]);
        await db.run(
          'DELETE FROM reflexion_reactions WHERE reflexion_id IN (SELECT id FROM reflexions WHERE object_id=?)',
          [target],
        );
        await db.run('DELETE FROM reactions WHERE object_id=?', [target]);
        await db.run('DELETE FROM saved_objects WHERE object_id=?', [target]);
        await db.run(
          "UPDATE reports SET status='resolved',resolved_at=?,resolved_by=?,resolution='Публикация удалена владельцем' WHERE status='open' AND ((target_type='object' AND target_id=?) OR (target_type='reflexion' AND target_id IN (SELECT id FROM reflexions WHERE object_id=?)))",
          [now(), actor, target, target],
        );
        await db.run('DELETE FROM reflexions WHERE object_id=?', [target]);
        await db.run('DELETE FROM objects WHERE id=?', [target]);
        await audit(db, actor, 'object.delete', 'object', target, now(), input.reason);
      });
      io.emit('moderation_update', { object_id: target });
      res.json({ ok: true });
    }),
  );
  app.delete(
    '/api/admin/reflexions/:id',
    guard,
    route(async (req, res) => {
      const target = id(req.params.id),
        actor = currentUser(req).id,
        input = removal.parse(req.body);
      const objectId = await mutate(actor, async () => {
        const row = await db.get<{ object_id: number; removed: number }>(
          'SELECT object_id,removed FROM reflexions WHERE id=?',
          [target],
        );
        if (!row) throw notFound();
        if (row.removed) throw new HttpError(409, 'Комментарий уже удалён.');
        await db.run("UPDATE reflexions SET content='',removed=1 WHERE id=?", [target]);
        await db.run('DELETE FROM reflexion_reactions WHERE reflexion_id=?', [target]);
        await db.run(
          "UPDATE reports SET status='resolved',resolved_at=?,resolved_by=?,resolution='Комментарий удалён владельцем' WHERE target_type='reflexion' AND target_id=? AND status='open'",
          [now(), actor, target],
        );
        await audit(db, actor, 'reflexion.delete', 'reflexion', target, now(), input.reason);
        return row.object_id;
      });
      io.emit('moderation_update', { object_id: objectId });
      res.json({ ok: true });
    }),
  );
  app.put(
    '/api/admin/users/:id/restriction',
    guard,
    route(async (req, res) => {
      const target = id(req.params.id),
        actor = currentUser(req).id;
      const input = z
        .object({
          kind: z.enum(['blocked', 'publishing']),
          reason,
          until: z.iso.datetime({ offset: true }).nullable(),
        })
        .strict()
        .parse(req.body);
      const until = input.until === null ? null : Date.parse(input.until);
      if (until !== null && until <= now())
        throw new HttpError(400, 'Окончание ограничения должно быть в будущем.');
      await mutate(actor, async () => {
        if (!(await db.get('SELECT id FROM users WHERE id=?', [target]))) throw notFound();
        if (
          await db.get(
            'SELECT 1 FROM site_owner WHERE user_id=? UNION ALL SELECT 1 FROM chronicle_program WHERE publisher_id=?',
            [target, target],
          )
        )
          throw new HttpError(409, 'Нельзя ограничить владельца или системный аккаунт.');
        await db.run(
          'INSERT INTO user_restrictions(user_id,kind,reason,expires_at,created_at,actor_id) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET kind=excluded.kind,reason=excluded.reason,expires_at=excluded.expires_at,created_at=excluded.created_at,actor_id=excluded.actor_id',
          [target, input.kind, input.reason, until, now(), actor],
        );
        await db.run('DELETE FROM admin_sessions WHERE user_id=?', [target]);
        await audit(db, actor, 'user.restrict', 'user', target, now(), input.reason, {
          kind: input.kind,
          until,
        });
      });
      io.to(userRoom(target)).emit('account_restricted');
      if (input.kind === 'blocked') io.in(userRoom(target)).disconnectSockets(true);
      res.json({ ok: true });
    }),
  );
  app.delete(
    '/api/admin/users/:id/restriction',
    guard,
    route(async (req, res) => {
      const target = id(req.params.id),
        actor = currentUser(req).id,
        input = z.object({ reason }).strict().parse(req.body);
      await mutate(actor, async () => {
        const deleted = await db.run('DELETE FROM user_restrictions WHERE user_id=?', [target]);
        if (!deleted.changes) throw notFound();
        await audit(db, actor, 'user.unrestrict', 'user', target, now(), input.reason);
      });
      res.json({ ok: true });
    }),
  );
  app.post(
    '/api/reports',
    required,
    route(async (req, res) => {
      const input = z
        .object({
          target_type: z.enum(['object', 'reflexion', 'user']),
          target_id: z.number().int().positive(),
          reason: z.enum(['Спам', 'Оскорбления', 'Опасный контент', 'Нарушение приватности', 'Другое']),
          details: z.string().trim().max(1000).default(''),
        })
        .strict()
        .parse(req.body);
      await db.transaction(async () => {
        const table = { object: 'objects', reflexion: 'reflexions', user: 'users' }[input.target_type];
        if (
          !(await db.get(
            `SELECT id FROM ${table} WHERE id=?${input.target_type === 'reflexion' ? ' AND removed=0' : ''}`,
            [input.target_id],
          ))
        )
          throw notFound();
        const actor = currentUser(req).id;
        if (
          await db.get(
            "SELECT 1 FROM reports WHERE reporter_id=? AND target_type=? AND target_id=? AND status='open'",
            [actor, input.target_type, input.target_id],
          )
        )
          throw new HttpError(409, 'Вы уже отправили жалобу. Она ожидает рассмотрения.', 'REPORT_EXISTS');
        if (
          (await db.get<{ n: number }>(
            'SELECT COUNT(*) AS n FROM reports WHERE reporter_id=? AND created_at>?',
            [actor, now() - 3_600_000],
          ))!.n >= 5
        )
          throw new HttpError(429, 'Можно отправить не более 5 жалоб в час.', 'REPORT_LIMIT');
        await db.run(
          'INSERT INTO reports(id,reporter_id,target_type,target_id,reason,details,created_at) VALUES(?,?,?,?,?,?,?)',
          [randomUUID(), actor, input.target_type, input.target_id, input.reason, input.details, now()],
        );
      });
      res.status(201).json({ ok: true });
    }),
  );
  app.patch(
    '/api/admin/reports/:id',
    guard,
    route(async (req, res) => {
      const reportId = z.uuid().parse(req.params.id),
        actor = currentUser(req).id,
        input = z
          .object({ status: z.enum(['resolved', 'dismissed']), resolution: reason })
          .strict()
          .parse(req.body);
      await mutate(actor, async () => {
        const updated = await db.run(
          "UPDATE reports SET status=?,resolution=?,resolved_at=?,resolved_by=? WHERE id=? AND status='open'",
          [input.status, input.resolution, now(), actor, reportId],
        );
        if (!updated.changes) throw new HttpError(409, 'Жалоба уже обработана или не найдена.');
        await audit(db, actor, 'report.' + input.status, 'report', null, now(), input.resolution, {
          reportId,
        });
      });
      res.json({ ok: true });
    }),
  );
  const announcement = async () => {
    const row = (await db.get<{ title: string; body: string; active: number; version: number }>(
      'SELECT title,body,active,version FROM site_announcement WHERE id=1',
    ))!;
    return { ...row, active: Boolean(row.active) };
  };
  app.get(
    '/api/announcement',
    route(async (_req, res) => {
      const row = await announcement();
      res.json({ announcement: row.active ? row : null });
    }),
  );
  app.get(
    '/api/admin/announcement',
    guard,
    route(async (_req, res) => res.json(await announcement())),
  );
  app.patch(
    '/api/admin/announcement',
    guard,
    route(async (req, res) => {
      const input = z
          .object({
            title: z.string().trim().max(80),
            body: z.string().trim().max(1000),
            active: z.boolean(),
            version: z.number().int().positive(),
          })
          .strict()
          .refine((v) => !v.active || (v.title.length > 0 && v.body.length > 0))
          .parse(req.body),
        actor = currentUser(req).id;
      await mutate(actor, async () => {
        const update = await db.run(
          'UPDATE site_announcement SET title=?,body=?,active=?,version=version+1 WHERE id=1 AND version=?',
          [input.title, input.body, Number(input.active), input.version],
        );
        if (!update.changes)
          throw new HttpError(
            409,
            'Объявление изменено в другой вкладке. Обновите страницу.',
            'VERSION_CONFLICT',
          );
        await audit(db, actor, 'announcement.update', 'announcement', 1, now(), '', { active: input.active });
      });
      io.emit('announcement_update');
      res.json(await announcement());
    }),
  );
}
