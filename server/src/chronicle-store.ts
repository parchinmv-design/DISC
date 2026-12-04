import type { ChronicleOption, ChronicleRound } from '../../shared/chronicles.js';
import { chroniclePhase } from '../../shared/chronicles.js';
import type { Database } from './db.js';
import { HttpError } from './http.js';
import { assertAllowed } from './access.js';

export interface ProgramRow {
  starts_at: number;
  publisher_id: number;
  next_topics: string | null;
  next_index: number | null;
  version: number;
}
export interface RoundRow {
  id: number;
  cycle_index: number;
  starts_at: number;
  voting_ends_at: number;
  ends_at: number;
  winner_id: number | null;
  object_id: number | null;
  archived_at: number | null;
}
export class DatabaseChronicleStore {
  constructor(readonly db: Database) {}
  program() {
    return this.db.get<ProgramRow>(
      'SELECT starts_at,publisher_id,next_topics,next_index,version FROM chronicle_program WHERE id=1',
    );
  }
  round(id: number) {
    return this.db.get<RoundRow>('SELECT * FROM chronicle_rounds WHERE id=?', [id]);
  }
  async canManage(userId?: number) {
    return (
      userId !== undefined &&
      Boolean(
        await this.db.get(
          'SELECT 1 FROM chronicle_curators WHERE user_id=? UNION ALL SELECT 1 FROM site_owner WHERE user_id=?',
          [userId, userId],
        ),
      )
    );
  }
  options(roundId: number) {
    return this.db.all<ChronicleOption>(
      `SELECT o.id,o.position,o.title,o.description,COUNT(v.user_id) AS votes
      FROM chronicle_options o LEFT JOIN chronicle_votes v ON v.option_id=o.id
      WHERE o.round_id=? GROUP BY o.id ORDER BY o.position`,
      [roundId],
    );
  }
  async snapshot(row: RoundRow, now: number, userId?: number): Promise<ChronicleRound> {
    const options = await this.options(row.id);
    const mine =
      userId === undefined
        ? undefined
        : await this.db.get<{ option_id: number }>(
            'SELECT option_id FROM chronicle_votes WHERE round_id=? AND user_id=?',
            [row.id, userId],
          );
    const stats =
      row.object_id === null
        ? undefined
        : await this.db.get<{ replies: number; reactions: number }>(
            `SELECT (SELECT COUNT(*) FROM reflexions WHERE object_id=?) AS replies,
      (SELECT COUNT(*) FROM reactions WHERE object_id=?) AS reactions`,
            [row.object_id, row.object_id],
          );
    return {
      id: row.id,
      number: row.cycle_index + 1,
      phase: chroniclePhase(now, row.voting_ends_at, row.ends_at),
      startsAt: row.starts_at,
      votingEndsAt: row.voting_ends_at,
      endsAt: row.ends_at,
      options,
      totalVotes: options.reduce((sum, option) => sum + option.votes, 0),
      myVote: mine?.option_id ?? null,
      winnerId: row.winner_id,
      observationId: row.object_id,
      reflexionCount: stats?.replies ?? 0,
      reactionCount: stats?.reactions ?? 0,
    };
  }
}

/** Check the server deadline and mutate under the same SQLite write lock. */
export function writeDiscussion<T>(
  db: Database,
  objectId: number,
  now: () => number,
  work: () => Promise<T>,
  userId?: number,
) {
  return db.transaction(async () => {
    if (userId !== undefined) await assertAllowed(db, userId, now(), true);
    const object = await db.get<{ closed: number }>('SELECT closed FROM objects WHERE id=?', [objectId]);
    if (!object) throw new HttpError(404, 'Наблюдение не найдено.');
    if (object.closed)
      throw new HttpError(
        409,
        'Владелец закрыл обсуждение. Ответы и оценки доступны для чтения.',
        'DISCUSSION_CLOSED',
      );
    const round = await db.get<{ ends_at: number }>(
      'SELECT ends_at FROM chronicle_rounds WHERE object_id=?',
      [objectId],
    );
    if (round && now() >= round.ends_at)
      throw new HttpError(
        409,
        'Обсуждение завершено и сохранено в хрониках. Ответы и оценки доступны только для чтения.',
        'CHRONICLE_CLOSED',
        { endsAt: round.ends_at },
      );
    return work();
  });
}
