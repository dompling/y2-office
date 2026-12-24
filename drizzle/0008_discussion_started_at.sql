ALTER TABLE tasks ADD COLUMN discussion_started_at INTEGER;
--> statement-breakpoint
UPDATE tasks SET discussion_started_at = created_at WHERE discussion_started_at IS NULL;
