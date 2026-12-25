CREATE TABLE autonomy_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  interval_minutes INTEGER NOT NULL DEFAULT 10 CHECK (interval_minutes BETWEEN 1 AND 120),
  next_at INTEGER NOT NULL DEFAULT 0,
  active_run TEXT,
  active_expires_at INTEGER NOT NULL DEFAULT 0,
  last_member_id INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
INSERT INTO autonomy_settings (id) VALUES (1);
--> statement-breakpoint
CREATE TABLE autonomy_activities (
  id TEXT PRIMARY KEY NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  client_id TEXT NOT NULL,
  map_id TEXT NOT NULL,
  member_id INTEGER,
  member_name TEXT NOT NULL DEFAULT '办公室',
  member_role TEXT NOT NULL DEFAULT '',
  trigger TEXT NOT NULL DEFAULT 'timer',
  action TEXT NOT NULL DEFAULT '',
  target_station TEXT NOT NULL DEFAULT '',
  target_zone TEXT NOT NULL DEFAULT '',
  proposed_speech TEXT NOT NULL DEFAULT '',
  spoken_text TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('thinking','planned','executing','completed','failed','cancelled','skipped')),
  detail TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX autonomy_activities_created_idx ON autonomy_activities(created_at DESC);
--> statement-breakpoint
CREATE INDEX autonomy_activities_member_created_idx ON autonomy_activities(member_id, created_at DESC);
