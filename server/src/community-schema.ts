export const communitySchema = `
CREATE TABLE chronicle_suggestions (
 id TEXT PRIMARY KEY,
 round_id INTEGER NOT NULL REFERENCES chronicle_rounds(id),
 user_id INTEGER NOT NULL REFERENCES users(id),
 title TEXT NOT NULL,
 description TEXT NOT NULL,
 created_at BIGINT NOT NULL,
 status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','reviewed')),
 UNIQUE(round_id,user_id)
);
CREATE INDEX idx_chronicle_suggestions_queue ON chronicle_suggestions(status,created_at);
`;
