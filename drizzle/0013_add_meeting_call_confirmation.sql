ALTER TABLE tasks ADD COLUMN meeting_call_confirmed_at INTEGER;
--> statement-breakpoint
ALTER TABLE tasks ADD COLUMN meeting_call_note TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE tasks ADD COLUMN meeting_kick_count INTEGER NOT NULL DEFAULT 0;
