import type { Express, RequestHandler } from 'express';
import { z } from 'zod';
import type { LibraryEntry, LibraryPage } from '../../shared/types.js';
import type { Database } from './db.js';
import { currentUser } from './auth.js';
import { id, route } from './http.js';
import { objectById } from './objects.js';
import { reflexionById } from './reflexions.js';

export function configureLibrary(app: Express, db: Database, required: RequestHandler) {
  app.post(
    '/api/objects/:id/save',
    required,
    route(async (req, res) => {
      const objectId = id(req.params.id);
      const userId = currentUser(req).id;
      const { saved } = z.object({ saved: z.boolean() }).strict().parse(req.body);
      await objectById(db, objectId);
      if (saved)
        await db.run(
          'INSERT INTO saved_objects(user_id,object_id) VALUES (?,?) ON CONFLICT(user_id,object_id) DO NOTHING',
          [userId, objectId],
        );
      else await db.run('DELETE FROM saved_objects WHERE user_id = ? AND object_id = ?', [userId, objectId]);
      res.json({ is_saved: saved });
    }),
  );
  app.get(
    '/api/me/library',
    required,
    route(async (req, res) => {
      const { section, limit, offset } = z
        .object({
          section: z.enum(['saved', 'aware', 'chaotic']).default('saved'),
          limit: z.coerce.number().int().min(1).max(50).default(20),
          offset: z.coerce.number().int().min(0).max(1000000).default(0),
        })
        .parse(req.query);
      const userId = currentUser(req).id;
      type Entry = { kind: 'observation' | 'reflexion'; id: number; activity_at: string };
      const query =
        section === 'saved'
          ? `SELECT 'observation' AS kind,object_id AS id,created_at AS activity_at FROM saved_objects WHERE user_id = ?`
          : `SELECT 'observation' AS kind,object_id AS id,created_at AS activity_at FROM reactions WHERE user_id = ? AND type = ?
         UNION ALL SELECT 'reflexion' AS kind,reflexion_id AS id,created_at AS activity_at FROM reflexion_reactions WHERE user_id = ? AND type = ?`;
      const rows = await db.all<Entry>(`${query} ORDER BY activity_at DESC,id DESC,kind LIMIT ? OFFSET ?`, [
        ...(section === 'saved' ? [userId] : [userId, section, userId, section]),
        limit + 1,
        offset,
      ]);
      const items: LibraryEntry[] = await Promise.all(
        rows.slice(0, limit).map(async (row) =>
          row.kind === 'observation'
            ? {
                kind: 'observation' as const,
                activity_at: row.activity_at,
                observation: await objectById(db, row.id, userId),
              }
            : {
                kind: 'reflexion' as const,
                activity_at: row.activity_at,
                reflexion: await reflexionById(db, row.id, userId),
              },
        ),
      );
      const page: LibraryPage = { items, hasMore: rows.length > limit };
      res.json(page);
    }),
  );
}
