UPDATE activity_log SET text = replace(text, '未指派', '全员') WHERE text LIKE '%未指派%';
