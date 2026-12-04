// Only for constructing historical fixtures from a disposable current SQLite database.
export const removeAdminSchema = `
DROP TABLE chronicle_suggestions;
DROP TABLE admin_sessions; DROP TABLE user_restrictions; DROP TABLE site_owner;
DROP TABLE reports; DROP TABLE admin_audit; DROP TABLE site_announcement;
ALTER TABLE objects DROP COLUMN pinned; ALTER TABLE objects DROP COLUMN closed;
ALTER TABLE reflexions DROP COLUMN removed;
`;
