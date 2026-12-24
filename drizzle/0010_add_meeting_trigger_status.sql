ALTER TABLE tasks ADD COLUMN meeting_trigger_status TEXT NOT NULL DEFAULT 'none';
--> statement-breakpoint
ALTER TABLE tasks ADD COLUMN meeting_trigger_error TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE tasks ADD COLUMN meeting_trigger_at INTEGER;
