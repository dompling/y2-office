import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const members = sqliteTable("members", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  role: text("role").notNull(),
  status: text("status", {
    enum: ["idle", "busy", "meeting", "slacking", "offline"],
  })
    .notNull()
    .default("idle"),
  color: text("color").notNull().default("#0f766e"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const tasks = sqliteTable("tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  // 结果/汇报: what was actually done / found, filled in on completion.
  report: text("report").notNull().default(""),
  // 结论方案: the plan the meeting hands to the boss before he develops.
  conclusion: text("conclusion").notNull().default(""),
  assigneeId: integer("assignee_id"),
  priority: text("priority", { enum: ["low", "normal", "high", "urgent"] })
    .notNull()
    .default("normal"),
  status: text("status", { enum: ["discussing", "concluded", "boss_doing", "done"] })
    .notNull()
    .default("discussing"),
  dueDate: text("due_date"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  // 本轮讨论开始时间：讨论限时 10 分钟从这里算。放回讨论时重置，
  // 超时没意见/意见不齐，老板直接按已有意见定结论开发，不等齐四人。
  discussionStartedAt: integer("discussion_started_at", { mode: "timestamp_ms" }),
  // 结论定下的时间：晚于讨论截止就是「超时定结论」，卡上标注缺席名单。
  conclusionAt: integer("conclusion_at", { mode: "timestamp_ms" }),
  // 发任务即开会：createTask 成功后立刻事件触发老板 agent 去喊员工
  // 开会（不靠定时轮询）。none=老任务还没触发过，pending=正在触发，
  // started=老板已去喊人，failed=触发失败（错误记在下面，卡上可见可重试）。
  meetingTriggerStatus: text("meeting_trigger_status", {
    enum: ["none", "pending", "started", "failed"],
  })
    .notNull()
    .default("none"),
  meetingTriggerError: text("meeting_trigger_error").notNull().default(""),
  meetingTriggerAt: integer("meeting_trigger_at", { mode: "timestamp_ms" }),
  // 喊人确认：触发成功只代表老板分身被接受，不代表消息真发了。
  // 老板分身把四条开会消息真发出去后立刻调 confirmMeetingCall 回
  // 任务卡确认（时间+说明发给了谁/谁没发成）；没确认就不算喊了人，
  // 看门狗超时自动再触发。meetingKickCount 是本轮已触发次数，
  // 看门狗据此封顶自动重试，超了标 failed 让老板手动重试。
  meetingCallConfirmedAt: integer("meeting_call_confirmed_at", { mode: "timestamp_ms" }),
  meetingCallNote: text("meeting_call_note").notNull().default(""),
  meetingKickCount: integer("meeting_kick_count").notNull().default(0),
  // 任务专属会议令牌：触发老板 agent 时生成、只写进给老板的任务
  // 消息，绝不下发给客户端。老板分身无 ctx.viewer，靠带这个令牌
  // 调用记意见/定结论/认领/汇报才被认作老板；没令牌的无身份调用
  // 一律拒绝。每次重新触发都换新令牌。
  meetingToken: text("meeting_token").notNull().default(""),
  completedAt: integer("completed_at", { mode: "timestamp_ms" }),
});

export const announcements = sqliteTable("announcements", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  pinned: integer("pinned").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const activityLog = sqliteTable("activity_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  text: text("text").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

// 讨论意见: one row per opinion voiced in the meeting, author name/role
// snapshotted so the record survives member edits.
export const taskOpinions = sqliteTable("task_opinions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  taskId: integer("task_id").notNull(),
  authorName: text("author_name").notNull(),
  authorRole: text("author_role").notNull().default(""),
  body: text("body").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// 发言/回话: messages a member (or the boss) sends outside a task's
// discussion record — 报到、回话、日常发言. The latest one tops that
// person's speech bubble in the office scene; discussion opinions live
// in task_opinions and bubble the same way. Author name/role snapshotted
// like opinions.
export const memberSpeeches = sqliteTable("member_speeches", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  authorName: text("author_name").notNull(),
  authorRole: text("author_role").notNull().default(""),
  kind: text("kind", { enum: ["checkin", "reply", "message"] })
    .notNull()
    .default("reply"),
  body: text("body").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Durable owner-enabled AI leisure rounds. Runtime scene playback, not the
// inference call alone, determines whether an action actually completed.
export const autonomySettings = sqliteTable("autonomy_settings", {
  id: integer("id").primaryKey(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(false),
  intervalMinutes: integer("interval_minutes").notNull().default(10),
  nextAt: integer("next_at").notNull().default(0),
  activeRun: text("active_run"),
  activeExpiresAt: integer("active_expires_at").notNull().default(0),
  lastMemberId: integer("last_member_id").notNull().default(0),
  revision: integer("revision").notNull().default(0),
});

export const autonomyActivities = sqliteTable("autonomy_activities", {
  id: text("id").primaryKey(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  clientId: text("client_id").notNull(),
  mapId: text("map_id").notNull(),
  memberId: integer("member_id"),
  memberName: text("member_name").notNull().default("办公室"),
  memberRole: text("member_role").notNull().default(""),
  trigger: text("trigger").notNull().default("timer"),
  action: text("action").notNull().default(""),
  targetStation: text("target_station").notNull().default(""),
  targetZone: text("target_zone").notNull().default(""),
  proposedSpeech: text("proposed_speech").notNull().default(""),
  spokenText: text("spoken_text").notNull().default(""),
  status: text("status", { enum: ["thinking", "planned", "executing", "completed", "failed", "cancelled", "skipped"] }).notNull(),
  detail: text("detail").notNull().default(""),
});
