/** Shared additive migration; public reputation never grants administrative access. */
export const adminSchema = `
CREATE TABLE site_owner (id INTEGER PRIMARY KEY CHECK(id=1), user_id INTEGER NOT NULL UNIQUE REFERENCES users(id));
CREATE TABLE admin_sessions (
 token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 bearer_hash TEXT NOT NULL, expires_at BIGINT NOT NULL
);
CREATE INDEX idx_admin_sessions_expiry ON admin_sessions(expires_at);
CREATE TABLE user_restrictions (
 user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('blocked','publishing')), reason TEXT NOT NULL,
 expires_at BIGINT, created_at BIGINT NOT NULL, actor_id INTEGER NOT NULL REFERENCES users(id)
);
ALTER TABLE objects ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0 CHECK(pinned IN (0,1));
ALTER TABLE objects ADD COLUMN closed INTEGER NOT NULL DEFAULT 0 CHECK(closed IN (0,1));
ALTER TABLE reflexions ADD COLUMN removed INTEGER NOT NULL DEFAULT 0 CHECK(removed IN (0,1));
CREATE TABLE reports (
 id TEXT PRIMARY KEY, reporter_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
 target_type TEXT NOT NULL CHECK(target_type IN ('object','reflexion','user')), target_id INTEGER NOT NULL,
 reason TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', created_at BIGINT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','dismissed')),
 resolved_at BIGINT, resolved_by INTEGER REFERENCES users(id), resolution TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX idx_reports_open ON reports(reporter_id,target_type,target_id) WHERE status='open';
CREATE INDEX idx_reports_queue ON reports(status,created_at DESC,id);
CREATE INDEX idx_reports_limit ON reports(reporter_id,created_at);
CREATE TABLE admin_audit (
 id TEXT PRIMARY KEY, actor_id INTEGER NOT NULL REFERENCES users(id), action TEXT NOT NULL,
 target_type TEXT NOT NULL, target_id INTEGER, reason TEXT NOT NULL DEFAULT '',
 metadata TEXT NOT NULL DEFAULT '{}', created_at BIGINT NOT NULL
);
CREATE INDEX idx_admin_audit_time ON admin_audit(created_at DESC,id);
CREATE TABLE site_announcement (
 id INTEGER PRIMARY KEY CHECK(id=1), title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '',
 active INTEGER NOT NULL DEFAULT 0 CHECK(active IN (0,1)), version INTEGER NOT NULL DEFAULT 1
);
INSERT INTO site_announcement(id) VALUES(1);
`;
