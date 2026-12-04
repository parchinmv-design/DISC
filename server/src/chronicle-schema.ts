export const chronicleSchema = `
CREATE TABLE IF NOT EXISTS chronicle_program (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  starts_at INTEGER NOT NULL,
  publisher_id INTEGER NOT NULL REFERENCES users(id),
  next_topics TEXT,
  next_index INTEGER,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0)
);
CREATE TABLE IF NOT EXISTS chronicle_rounds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cycle_index INTEGER NOT NULL UNIQUE CHECK(cycle_index >= 0),
  starts_at INTEGER NOT NULL,
  voting_ends_at INTEGER NOT NULL CHECK(voting_ends_at = starts_at + 86400000),
  ends_at INTEGER NOT NULL CHECK(ends_at = starts_at + 604800000),
  winner_id INTEGER REFERENCES chronicle_options(id),
  object_id INTEGER UNIQUE REFERENCES objects(id),
  archived_at INTEGER
);
CREATE TABLE IF NOT EXISTS chronicle_options (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  round_id INTEGER NOT NULL REFERENCES chronicle_rounds(id),
  position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 4),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  UNIQUE(round_id,position), UNIQUE(round_id,id)
);
CREATE TABLE IF NOT EXISTS chronicle_votes (
  round_id INTEGER NOT NULL REFERENCES chronicle_rounds(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  option_id INTEGER NOT NULL,
  PRIMARY KEY(round_id,user_id),
  FOREIGN KEY(round_id,option_id) REFERENCES chronicle_options(round_id,id)
);
CREATE INDEX IF NOT EXISTS idx_chronicle_votes_option ON chronicle_votes(option_id);
CREATE INDEX IF NOT EXISTS idx_chronicle_rounds_end ON chronicle_rounds(ends_at DESC);
CREATE TABLE IF NOT EXISTS chronicle_curators (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE
);
`;
