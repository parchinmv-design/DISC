import type { Express, RequestHandler } from 'express';
import type { Server } from 'socket.io';
import { z } from 'zod';
import {
  threadReactionTypes,
  type ProfileReflexion,
  type Reflexion,
  type ThreadReactionType,
} from '../../shared/types.js';
import type { Database } from './db.js';
import { currentUser } from './auth.js';
import { content, HttpError, id, route } from './http.js';
import { avatarUrl } from './avatar-url.js';
import { writeDiscussion } from './chronicle-store.js';

type Row = ProfileReflexion & {
  aware_count: number;
  chaotic_count: number;
  my_reaction: ThreadReactionType | null;
  author_avatar_version: string | null;
};
export async function listReflexions(
  db: Database,
  filter: 'object' | 'author' | 'id',
  value: number,
  viewerId?: number,
): Promise<ProfileReflexion[]> {
  const column = { object: 'r.object_id', author: 'r.author_id', id: 'r.id' }[filter];
  const rows = await db.all<Row>(
    `SELECT r.id,r.object_id,r.author_id,r.content,r.created_at,r.parent_id,r.removed,
    u.username AS author_name,u.avatar_version AS author_avatar_version,o.title AS object_title,
    COALESCE(SUM(CASE WHEN v.type = 'aware' THEN 1 ELSE 0 END),0) AS aware_count,
    COALESCE(SUM(CASE WHEN v.type = 'chaotic' THEN 1 ELSE 0 END),0) AS chaotic_count,
    (SELECT type FROM reflexion_reactions WHERE user_id = ? AND reflexion_id = r.id) AS my_reaction
    FROM reflexions r JOIN users u ON u.id = r.author_id JOIN objects o ON o.id = r.object_id
    LEFT JOIN reflexion_reactions v ON v.reflexion_id = r.id
    WHERE ${column} = ? ${filter === 'author' ? 'AND r.removed=0' : ''} GROUP BY r.id,u.id,o.id ORDER BY r.created_at DESC,r.id DESC`,
    [viewerId ?? null, value],
  );
  return rows.map((row) => ({
    id: row.id,
    object_id: row.object_id,
    author_id: row.author_id,
    author_name: row.author_name,
    author_avatar_url: avatarUrl(row.author_id, row.author_avatar_version),
    content: row.removed ? '' : row.content,
    removed: Boolean(row.removed),
    created_at: row.created_at,
    parent_id: row.parent_id ?? null,
    object_title: row.object_title,
    reactions: {
      ...(row.aware_count ? { aware: row.aware_count } : {}),
      ...(row.chaotic_count ? { chaotic: row.chaotic_count } : {}),
    },
    my_reaction: row.my_reaction,
  }));
}
export async function reflexionById(
  db: Database,
  value: number,
  viewerId?: number,
): Promise<ProfileReflexion> {
  const row = (await listReflexions(db, 'id', value, viewerId))[0];
  if (!row) throw new HttpError(404, 'Рефлексия не найдена.', 'REFLEXION_NOT_FOUND');
  return row;
}
export function configureReflexions(
  app: Express,
  db: Database,
  io: Server,
  required: RequestHandler,
  now: () => number = Date.now,
) {
  app.post(
    '/api/objects/:id/reflexions',
    required,
    route(async (req, res) => {
      const objectId = id(req.params.id);
      const user = currentUser(req);
      const input = z
        .object({ content: content(1000), parent_id: z.number().int().positive().nullable().optional() })
        .strict()
        .parse(req.body);
      if (!(await db.get('SELECT id FROM objects WHERE id = ?', [objectId])))
        throw new HttpError(404, 'Наблюдение не найдено.');
      if (input.parent_id) {
        const parent = await reflexionById(db, input.parent_id);
        if (parent.object_id !== objectId)
          throw new HttpError(400, 'Ответ должен относиться к тому же наблюдению.', 'INVALID_PARENT');
      }
      const inserted = await writeDiscussion(
        db,
        objectId,
        now,
        async () => {
          if (
            input.parent_id &&
            !(await db.get('SELECT 1 FROM reflexions WHERE id=? AND object_id=? AND removed=0', [
              input.parent_id,
              objectId,
            ]))
          )
            throw new HttpError(409, 'Этот комментарий удалён. Выберите другой ответ.');
          return db.run('INSERT INTO reflexions (object_id,author_id,content,parent_id) VALUES (?,?,?,?)', [
            objectId,
            user.id,
            input.content,
            input.parent_id ?? null,
          ]);
        },
        user.id,
      );
      const reflexion = await reflexionById(db, inserted.lastID, user.id);
      io.emit('new_reflexion', { object_id: objectId, reflexion: { ...reflexion, my_reaction: null } });
      res.status(201).json(reflexion);
    }),
  );
  app.post(
    '/api/reflexions/:id/react',
    required,
    route(async (req, res) => {
      const reflexionId = id(req.params.id);
      const userId = currentUser(req).id;
      const { type } = z
        .object({ type: z.enum(threadReactionTypes).nullable() })
        .strict()
        .parse(req.body);
      const target = await reflexionById(db, reflexionId);
      const updated: Reflexion = await writeDiscussion(
        db,
        target.object_id,
        now,
        async () => {
          if (!(await db.get('SELECT 1 FROM reflexions WHERE id=? AND removed=0', [reflexionId])))
            throw new HttpError(409, 'Комментарий удалён.');
          if (type === null)
            await db.run('DELETE FROM reflexion_reactions WHERE user_id = ? AND reflexion_id = ?', [
              userId,
              reflexionId,
            ]);
          else
            await db.run(
              `INSERT INTO reflexion_reactions(user_id,reflexion_id,type) VALUES (?,?,?)
      ON CONFLICT(user_id,reflexion_id) DO UPDATE SET type = excluded.type,created_at = CURRENT_TIMESTAMP`,
              [userId, reflexionId, type],
            );
          return reflexionById(db, reflexionId, userId);
        },
        userId,
      );
      io.emit('reflexion_reaction_update', {
        object_id: target.object_id,
        reflexion_id: reflexionId,
        reactions: updated.reactions,
      });
      res.json({ reactions: updated.reactions, my_reaction: updated.my_reaction });
    }),
  );
}
