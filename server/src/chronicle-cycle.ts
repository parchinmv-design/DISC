import { CHRONICLE_DAY, CHRONICLE_WEEK, type ChronicleTopic } from '../../shared/chronicles.js';
import type { Database } from './db.js';
import { defaultChronicleTopics } from './chronicle-topics.js';
import { DatabaseChronicleStore, type ProgramRow, type RoundRow } from './chronicle-store.js';

/** Called only inside a transaction. Missed, inactive weeks never invent discussions. */
export async function advanceChronicle(store: DatabaseChronicleStore, program: ProgramRow, now: number) {
  const db = store.db;
  let changed = false;
  const pending = await db.all<RoundRow>(
    'SELECT * FROM chronicle_rounds WHERE archived_at IS NULL ORDER BY cycle_index',
  );
  for (const row of pending) {
    if (now >= row.voting_ends_at && row.object_id === null && row.winner_id === null) {
      await publishWinner(store, row, program.publisher_id);
      changed = true;
    }
    if (now >= row.ends_at) {
      await db.run('UPDATE chronicle_rounds SET archived_at=ends_at WHERE id=?', [row.id]);
      changed = true;
    }
  }
  const index = Math.max(0, Math.floor((now - program.starts_at) / CHRONICLE_WEEK));
  let current = await db.get<RoundRow>('SELECT * FROM chronicle_rounds WHERE cycle_index=?', [index]);
  if (!current) {
    const custom = program.next_topics && program.next_index === index;
    const topics: ChronicleTopic[] = custom
      ? JSON.parse(program.next_topics!)
      : defaultChronicleTopics(index);
    const starts = program.starts_at + index * CHRONICLE_WEEK;
    const inserted = await db.run(
      'INSERT INTO chronicle_rounds(cycle_index,starts_at,voting_ends_at,ends_at) VALUES(?,?,?,?)',
      [index, starts, starts + CHRONICLE_DAY, starts + CHRONICLE_WEEK],
    );
    for (const [position, topic] of topics.entries())
      await db.run('INSERT INTO chronicle_options(round_id,position,title,description) VALUES(?,?,?,?)', [
        inserted.lastID,
        position,
        topic.title,
        topic.description,
      ]);
    // A new week also invalidates drafts that were meant for the previous deadline.
    if (index > 0)
      await db.run(
        `UPDATE chronicle_program SET
          next_topics=CASE WHEN next_index<=? THEN NULL ELSE next_topics END,
          next_index=CASE WHEN next_index<=? THEN NULL ELSE next_index END,
          version=version+1 WHERE id=1`,
        [index, index],
      );
    current = (await store.round(inserted.lastID))!;
    changed = true;
  }
  if (now >= current.voting_ends_at && current.object_id === null && current.winner_id === null) {
    await publishWinner(store, current, program.publisher_id);
    current = (await store.round(current.id))!;
    changed = true;
  }
  return { current, changed };
}

async function publishWinner(store: DatabaseChronicleStore, row: RoundRow, authorId: number) {
  const winner = (await store.options(row.id)).sort(
    (a, b) => b.votes - a.votes || a.position - b.position,
  )[0]!;
  const db: Database = store.db;
  const result = await db.run(
    'INSERT INTO objects(author_id,title,description,tags,artifacts,created_at) VALUES(?,?,?,?,?,?)',
    [
      authorId,
      winner.title,
      winner.description,
      JSON.stringify(['хроники']),
      '[]',
      new Date(row.voting_ends_at).toISOString(),
    ],
  );
  await db.run('UPDATE chronicle_rounds SET winner_id=?,object_id=? WHERE id=?', [
    winner.id,
    result.lastID,
    row.id,
  ]);
}
