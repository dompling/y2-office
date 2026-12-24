ALTER TABLE tasks ADD COLUMN report TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
UPDATE tasks SET report = '成都周六12月26日多云 2~11°C，周日12月27日晴 4~12°C，都不下雨，早上冷注意保暖。' WHERE title = '看看周末天气' AND status = 'done' AND report = '';
