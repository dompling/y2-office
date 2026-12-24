ALTER TABLE tasks ADD COLUMN conclusion TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TABLE task_opinions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL,
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
UPDATE tasks SET status = 'boss_doing', assignee_id = 0 WHERE status = 'doing' AND assignee_id = 0;
--> statement-breakpoint
UPDATE tasks SET status = 'discussing', assignee_id = NULL WHERE status IN ('todo', 'doing');
