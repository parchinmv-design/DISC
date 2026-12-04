import type { Express, RequestHandler } from 'express';
import type { Server } from 'socket.io';
import { z } from 'zod';
import {
  reactionTypes,
  type Artifact,
  type Observation,
  type ReactionType,
  type Reflexion,
} from '../../shared/types.js';
import { currentUser } from './auth.js';
import { hashtagKey, normalizeHashtags, suggestedHashtags, validHashtag } from '../../shared/hashtags.js';
import type { HashtagSummary } from '../../shared/types.js';
import type { Database } from './db.js';
import { content, HttpError, id, route } from './http.js';
import { configureReflexions, listReflexions } from './reflexions.js';
import { avatarUrl } from './avatar-url.js';
import { writeDiscussion } from './chronicle-store.js';
import { recommendationOrder } from './recommendations.js';
import { parseArray } from './stored-json.js';
import { assertAllowed } from './access.js';

type Row = Omit<Observation, 'tags' | 'artifacts' | 'reactions' | 'my_reaction'> & {
  tags: string | null;
  artifacts: string | null;
  author_avatar_version: string | null;
};
type Reactions = Partial<Record<ReactionType, number>>;
const folded = (value: string): string => value.trim().normalize('NFC').toLocaleLowerCase('ru');
const baseQuery = `SELECT o.*, u.username AS author_name, u.avatar_version AS author_avatar_version,
  (SELECT COUNT(*) FROM reflexions r WHERE r.object_id = o.id) AS reflexion_count,
  (SELECT COUNT(*) FROM reactions r WHERE r.object_id = o.id) AS reaction_count
  FROM objects o JOIN users u ON u.id = o.author_id`;
export async function reactionStats(db: Database, objectId: number): Promise<Reactions> {
  const rows = await db.all<{ type: ReactionType; count: number }>(
    'SELECT type, COUNT(*) AS count FROM reactions WHERE object_id = ? GROUP BY type',
    [objectId],
  );
  return Object.fromEntries(
    rows.filter((row) => reactionTypes.includes(row.type)).map((row) => [row.type, row.count]),
  );
}
export async function hydrate(db: Database, row: Row, userId?: number): Promise<Observation> {
  const mine = userId
    ? await db.get<{ type: ReactionType }>('SELECT type FROM reactions WHERE object_id = ? AND user_id = ?', [
        row.id,
        userId,
      ])
    : undefined;
  const tags = normalizeHashtags(
    parseArray(row.tags).filter((tag): tag is string => typeof tag === 'string'),
  );
  const artifacts = parseArray(row.artifacts).flatMap((artifact): Artifact[] => {
    if (typeof artifact === 'string') return [{ title: artifact }];
    if (
      artifact &&
      typeof artifact === 'object' &&
      'title' in artifact &&
      typeof artifact.title === 'string'
    ) {
      return [
        {
          title: artifact.title,
          ...('description' in artifact && typeof artifact.description === 'string'
            ? { description: artifact.description }
            : {}),
        },
      ];
    }
    return [];
  });
  return {
    id: row.id,
    author_id: row.author_id,
    author_name: row.author_name,
    author_avatar_url: avatarUrl(row.author_id, row.author_avatar_version),
    title: row.title,
    description: row.description ?? '',
    created_at: row.created_at,
    pinned: Boolean(row.pinned),
    closed: Boolean(row.closed),
    reflexion_count: row.reflexion_count,
    tags,
    artifacts,
    reactions: await reactionStats(db, row.id),
    my_reaction: mine && reactionTypes.includes(mine.type) ? mine.type : null,
    is_saved: userId
      ? Boolean(
          await db.get('SELECT 1 FROM saved_objects WHERE user_id = ? AND object_id = ?', [userId, row.id]),
        )
      : false,
  };
}
export async function objectById(db: Database, objectId: number, userId?: number): Promise<Observation> {
  const row = await db.get<Row>(`${baseQuery} WHERE o.id = ?`, [objectId]);
  if (!row) throw new HttpError(404, 'Наблюдение не найдено.');
  return hydrate(db, row, userId);
}
export async function userObjects(db: Database, userId: number, viewerId?: number): Promise<Observation[]> {
  const rows = await db.all<Row>(`${baseQuery} WHERE o.author_id = ? ORDER BY o.created_at DESC, o.id DESC`, [
    userId,
  ]);
  return Promise.all(rows.map((row) => hydrate(db, row, viewerId)));
}
export function configureObjects(
  app: Express,
  db: Database,
  io: Server,
  optional: RequestHandler,
  required: RequestHandler,
  now: () => number = Date.now,
) {
  configureReflexions(app, db, io, required, now);
  app.get(
    '/api/hashtags',
    route(async (req, res) => {
      const query = z
        .object({
          q: z.string().max(100).default(''),
          limit: z.coerce.number().int().min(1).max(100).default(24),
        })
        .parse(req.query);
      const entries = new Map<string, { tag: string; objects: Set<number> }>(
        suggestedHashtags.map((tag) => [hashtagKey(tag), { tag, objects: new Set<number>() }]),
      );
      const rows = await db.all<{ id: number; value: string }>(
        db.dialect === 'postgres'
          ? `SELECT o.id,j.value FROM objects o CROSS JOIN LATERAL jsonb_array_elements_text(o.tags::jsonb) j(value)`
          : `SELECT o.id, j.value FROM objects o, json_each(CASE WHEN json_valid(o.tags) THEN o.tags ELSE '[]' END) j WHERE j.type = 'text'`,
      );
      for (const row of rows) {
        const key = hashtagKey(row.value);
        if (!key) continue;
        const entry = entries.get(key) ?? {
          tag: normalizeHashtags([row.value])[0]!,
          objects: new Set<number>(),
        };
        entry.objects.add(row.id);
        entries.set(key, entry);
      }
      const needle = hashtagKey(query.q);
      const catalog: HashtagSummary[] = [...entries.values()]
        .filter((entry) => hashtagKey(entry.tag).includes(needle))
        .map((entry) => ({ tag: entry.tag, count: entry.objects.size }))
        .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'ru'));
      res.json(catalog.slice(0, query.limit));
    }),
  );
  const querySchema = z.object({
    q: z.string().max(200).optional(),
    tag: z.string().max(100).optional(),
    author: z.string().max(30).optional(),
    sort: z.enum(['created_at', 'reflexion_count', 'reactions', 'recommended']).default('created_at'),
    order: z.enum(['asc', 'desc']).default('desc'),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().min(0).max(1000000).default(0),
  });
  const list = route(async (req, res) => {
    const query = querySchema.parse(req.query);
    const conditions: string[] =
      query.q?.trim() || query.tag || query.author
        ? []
        : ['NOT EXISTS (SELECT 1 FROM chronicle_rounds c WHERE c.object_id=o.id)'];
    const parameters: (string | number)[] = [];
    if (query.q?.trim()) {
      // JS provides Unicode case folding that SQLite LIKE lacks for Cyrillic.
      // Resolve matching IDs first, then keep final ordering/pagination in SQL.
      const candidates = await db.all<{ id: number; title: string; description: string | null }>(
        'SELECT id, title, description FROM objects',
      );
      const needle = folded(query.q);
      const matchingIds = candidates
        .filter(
          (candidate) =>
            folded(candidate.title).includes(needle) || folded(candidate.description ?? '').includes(needle),
        )
        .map((candidate) => candidate.id);
      conditions.push(
        db.dialect === 'postgres'
          ? 'o.id IN (SELECT value::integer FROM jsonb_array_elements_text(?::jsonb))'
          : 'o.id IN (SELECT value FROM json_each(?))',
      );
      parameters.push(JSON.stringify(matchingIds));
    }
    if (query.tag) {
      // SQLite's NOCASE only folds ASCII. Resolve the small tag vocabulary in JS,
      // then filter exact stored variants in SQL so ordering and pagination stay correct.
      const storedTags = await db.all<{ value: string }>(
        db.dialect === 'postgres'
          ? `SELECT DISTINCT j.value FROM objects o CROSS JOIN LATERAL jsonb_array_elements_text(o.tags::jsonb) j(value)`
          : `SELECT DISTINCT j.value FROM objects o, json_each(CASE WHEN json_valid(o.tags) THEN o.tags ELSE '[]' END) j WHERE j.type = 'text'`,
      );
      const variants = storedTags
        .filter((tag) => hashtagKey(tag.value) === hashtagKey(query.tag!))
        .map((tag) => tag.value);
      conditions.push(
        db.dialect === 'postgres'
          ? `EXISTS (SELECT 1 FROM jsonb_array_elements_text(o.tags::jsonb) t(value) WHERE value IN (SELECT value FROM jsonb_array_elements_text(?::jsonb)))`
          : `EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(o.tags) THEN o.tags ELSE '[]' END) WHERE value IN (SELECT value FROM json_each(?)))`,
      );
      parameters.push(JSON.stringify(variants));
    }
    if (query.author) {
      conditions.push('u.username = ?');
      parameters.push(query.author);
    }
    let sort =
      query.sort === 'reactions'
        ? 'reaction_count'
        : query.sort === 'reflexion_count'
          ? 'reflexion_count'
          : 'o.created_at';
    if (query.sort === 'recommended') {
      if (!req.user) throw new HttpError(401, 'Войдите, чтобы увидеть рекомендации.');
      const ranked = await recommendationOrder(db, req.user.id);
      if (!ranked.length) return void res.json([]);
      conditions.push(
        db.dialect === 'postgres'
          ? 'o.id IN (SELECT value::integer FROM jsonb_array_elements_text(?::jsonb))'
          : 'o.id IN (SELECT value FROM json_each(?))',
      );
      parameters.push(JSON.stringify(ranked.map((row) => row.id)));
      sort = `CASE o.id ${ranked.map(() => 'WHEN ? THEN ?').join(' ')} ELSE 0 END`;
      for (const row of ranked) parameters.push(row.id, row.score);
    }
    const sql = `${baseQuery}${conditions.length ? ` WHERE ${conditions.join(' AND ')}` : ''} ORDER BY o.pinned DESC, ${sort} ${query.order.toUpperCase()}, o.id ${query.order.toUpperCase()} LIMIT ? OFFSET ?`;
    const rows = await db.all<Row>(sql, [...parameters, query.limit, query.offset]);
    res.json(await Promise.all(rows.map((row) => hydrate(db, row, req.user?.id))));
  });
  app.get('/api/objects', optional, list);
  app.get('/api/objects/search', optional, list);
  app.get(
    '/api/objects/random',
    optional,
    route(async (req, res) => {
      const row = await db.get<Row>(`${baseQuery} ORDER BY RANDOM() LIMIT 1`);
      if (!row) throw new HttpError(404, 'Наблюдений пока нет.');
      res.json(await hydrate(db, row, req.user?.id));
    }),
  );
  app.get(
    '/api/objects/:id',
    optional,
    route(async (req, res) => {
      const objectId = id(req.params.id);
      const observation = await objectById(db, objectId, req.user?.id);
      const reflexions = await listReflexions(db, 'object', objectId, req.user?.id);
      const chronicle = await db.get<{ roundId: number; number: number; endsAt: number }>(
        'SELECT id AS "roundId",cycle_index+1 AS number,ends_at AS "endsAt" FROM chronicle_rounds WHERE object_id=?',
        [objectId],
      );
      res.json({
        ...observation,
        reflexions,
        ...(chronicle ? { chronicle: { ...chronicle, serverNow: now() } } : {}),
      });
    }),
  );
  const create = z
    .object({
      title: content(200),
      description: z.string().max(2000).default(''),
      tags: z.array(z.string().max(100).refine(validHashtag)).max(10).default([]),
      artifacts: z
        .array(z.object({ title: content(120), description: z.string().max(500).optional() }).strict())
        .max(10)
        .default([]),
    })
    .strict();
  app.post(
    '/api/objects',
    required,
    route(async (req, res) => {
      const user = currentUser(req);
      const input = create.parse(req.body);
      const result = await db.transaction(async () => {
        await assertAllowed(db, user.id, now(), true);
        return db.run(
          'INSERT INTO objects (author_id, title, description, tags, artifacts) VALUES (?, ?, ?, ?, ?)',
          [
            user.id,
            input.title,
            input.description,
            JSON.stringify(normalizeHashtags(input.tags)),
            JSON.stringify(input.artifacts),
          ],
        );
      });
      const observation = await objectById(db, result.lastID, user.id);
      io.emit('new_object', { ...observation, my_reaction: null });
      res.status(201).json(observation);
    }),
  );
  app.post(
    '/api/objects/:id/react',
    required,
    route(async (req, res) => {
      const objectId = id(req.params.id);
      const user = currentUser(req);
      const { type } = z
        .object({ type: z.enum(reactionTypes).nullable() })
        .strict()
        .parse(req.body);
      await objectById(db, objectId);
      const result = await writeDiscussion(
        db,
        objectId,
        now,
        async () => {
          const existing = await db.get<{ type: ReactionType }>(
            'SELECT type FROM reactions WHERE user_id = ? AND object_id = ?',
            [user.id, objectId],
          );
          const next = existing?.type === type ? null : type;
          if (next === null)
            await db.run('DELETE FROM reactions WHERE user_id = ? AND object_id = ?', [user.id, objectId]);
          else
            await db.run(
              `INSERT INTO reactions (user_id, object_id, type) VALUES (?, ?, ?) ON CONFLICT(user_id, object_id) DO UPDATE SET type = excluded.type`,
              [user.id, objectId, next],
            );
          return { reactions: await reactionStats(db, objectId), my_reaction: next };
        },
        user.id,
      );
      io.emit('reaction_update', { object_id: objectId, reactions: result.reactions });
      res.json(result);
    }),
  );
}
