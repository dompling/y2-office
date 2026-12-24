CREATE TABLE member_speeches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'reply',
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
