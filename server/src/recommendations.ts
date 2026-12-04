import type { Database } from './db.js';
import { hashtagKey } from '../../shared/hashtags.js';
import { parseArray } from './stored-json.js';

/** Transparent, bounded recommendations using only this account's interests and its own actions. */
export async function recommendationOrder(db: Database, userId: number) {
  const user = await db.get<{ interests: string }>('SELECT interests FROM users WHERE id=?', [userId]);
  const weights = new Map<string, number>();
  const key = (value: string) => hashtagKey(value.replace(/\s+/g, '_'));
  const add = (tag: string, weight: number) => weights.set(key(tag), (weights.get(key(tag)) ?? 0) + weight);
  for (const interest of parseArray(user?.interests ?? '[]'))
    if (typeof interest === 'string') add(interest, 3);
  const signals = await db.all<{ tags: string; weight: number }>(
    `SELECT tags,weight FROM (
    SELECT o.tags,CASE r.type WHEN 'aware' THEN 2 WHEN 'chaotic' THEN -1 ELSE 0 END AS weight,r.created_at AS at
      FROM reactions r JOIN objects o ON o.id=r.object_id WHERE r.user_id=?
    UNION ALL SELECT o.tags,2 AS weight,s.created_at AS at FROM saved_objects s JOIN objects o ON o.id=s.object_id WHERE s.user_id=?
    UNION ALL SELECT o.tags,CASE r.type WHEN 'aware' THEN 1 ELSE -1 END AS weight,r.created_at AS at
      FROM reflexion_reactions r JOIN reflexions f ON f.id=r.reflexion_id JOIN objects o ON o.id=f.object_id WHERE r.user_id=?
    ) signals ORDER BY at DESC LIMIT 100`,
    [userId, userId, userId],
  );
  for (const signal of signals)
    for (const tag of parseArray(signal.tags)) if (typeof tag === 'string') add(tag, signal.weight);
  const candidates = await db.all<{ id: number; tags: string }>(`SELECT id,tags FROM objects o
    WHERE NOT EXISTS(SELECT 1 FROM chronicle_rounds c WHERE c.object_id=o.id)
    ORDER BY created_at DESC,id DESC LIMIT 1000`);
  return candidates.map((candidate) => ({
    id: candidate.id,
    score: parseArray(candidate.tags).reduce<number>(
      (score, tag) =>
        score + (typeof tag === 'string' ? Math.max(-5, Math.min(12, weights.get(key(tag)) ?? 0)) : 0),
      0,
    ),
  }));
}
