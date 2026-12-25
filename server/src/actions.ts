import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

// Build tag for stale-page detection: getOffice reports it, the
// client compares against its own copy (OFFICE_BUILD_TAG in
// client/src/App.tsx — bump BOTH together on edits that change what
// the page looks like). A web browser holding a cached old page sees
// a newer tag from the server and offers a refresh instead of
// silently showing the old characters/tasks UI.
const OFFICE_BUILD_TAG = 2026122502;

const memberStatus = z.enum(["idle", "busy", "meeting", "slacking", "offline"]);
// Workflow: 新任务先开会讨论（discussing），员工按岗位提意见，得出结论
// 方案（concluded）交给老板，老板一键认领开发（boss_doing），干完交
// 汇报（done）。任务不再具体分给某个员工。讨论限时 10 分钟：超时没
// 意见/意见不齐，老板直接按已有意见定结论开发，不等齐四个人；老板
// 随时可定结论（哪怕 0 意见、还没超时）。
const taskStatus = z.enum(["discussing", "concluded", "boss_doing", "done"]);
const priority = z.enum(["low", "normal", "high", "urgent"]);

const memberOut = z.object({
  id: z.number(),
  name: z.string(),
  role: z.string(),
  status: memberStatus,
  color: z.string(),
});

const opinionOut = z.object({
  id: z.number(),
  authorName: z.string(),
  authorRole: z.string(),
  body: z.string(),
  createdAt: z.string(),
});

// 报到/回话/发言: a member's (or the boss's) message outside a task
// discussion. The latest speech (or discussion opinion) tops that
// person's chat bubble in the office scene.
const speechKind = z.enum(["checkin", "reply", "message"]);
const speechOut = z.object({
  id: z.number(),
  authorName: z.string(),
  authorRole: z.string(),
  kind: speechKind,
  body: z.string(),
  createdAt: z.string(),
});

const taskOut = z.object({
  id: z.number(),
  title: z.string(),
  description: z.string(),
  report: z.string(),
  conclusion: z.string(),
  opinions: z.array(opinionOut),
  priority,
  status: taskStatus,
  dueDate: z.string().nullable(),
  createdAt: z.string(),
  // 本轮讨论开始时间，客户端据此算 10 分钟倒计时；老任务回填为创建时间。
  discussionStartedAt: z.string().nullable(),
  // 讨论截止时间（开始 + 10 分钟），过了就是超时，老板可直接定结论。
  discussionDeadlineAt: z.string().nullable(),
  // 结论定下的时间；晚于 discussionDeadlineAt 即超时定结论，标注缺席。
  conclusionAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  // 发任务即开会的触发状态：none 老任务未触发 / pending 触发中 /
  // started 老板已去喊人 / failed 触发失败（错误在 meetingTriggerError）。
  meetingTriggerStatus: z.enum(["none", "pending", "started", "failed"]),
  meetingTriggerError: z.string(),
  meetingTriggerAt: z.string().nullable(),
  // 喊人确认：老板分身真把开会消息发出去后回卡确认的时间和说明；
  // null = 还没确认喊人（触发成功不等于消息发了），看门狗会再喊。
  meetingCallConfirmedAt: z.string().nullable(),
  meetingCallNote: z.string(),
  meetingKickCount: z.number(),
});

const announcementOut = z.object({
  id: z.number(),
  title: z.string(),
  body: z.string(),
  pinned: z.boolean(),
  createdAt: z.string(),
});

const okResponse = z.object({ ok: z.literal(true) });

type MemberRow = typeof schema.members.$inferSelect;
type TaskRow = typeof schema.tasks.$inferSelect;
type OpinionRow = typeof schema.taskOpinions.$inferSelect;

function toMember(row: MemberRow): z.infer<typeof memberOut> {
  return { id: row.id, name: row.name, role: row.role, status: row.status, color: row.color };
}

// Management （发任务、删任务、成员/公告管理、老板认领开发、交汇报） is
// the boss's alone. Shared employees get addOpinion + setConclusion so
// they can voice their role's view and hand the conclusion to the boss.
function requireOwner(ctx: Ctx) {
  if (ctx.viewer?.isOwner !== true) {
    throw new Error("这是老板安静的管理操作。员工开会提意见、定结论方案，开发和派活管理归老板。");
  }
}

// 发任务时事件触发的老板 agent 任务跑起来没有 ctx.viewer（空间从主人
// 页面启动的任务就是这样）。无 viewer 不等于老板：会议推进动作
// （记意见、定结论、认领、交汇报）只认老板本人，或带对这个任务
// 专属会议令牌的老板分身（令牌触发时生成、只进给老板的任务消息、
// 不下发客户端）。管理动作仍只认老板本人。
function isBoss(ctx: Ctx, task?: TaskRow, meetingToken?: string): boolean {
  if (ctx.viewer?.isOwner === true) return true;
  if (ctx.viewer) return false;
  return Boolean(task && meetingToken && task.meetingToken && meetingToken === task.meetingToken);
}

// The four shared employees, matched by the Muse ID the runtime verified.
const EMPLOYEE_MEMBER_BY_MUSE_ID: Record<string, string> = {
  muse1lffwxnmnxae0025dk8z2wqjlzzff9kpfhv9rurfuhzprf3vdd3kqewq8mj: "Ziggy",
  muse1m5c7ckyxd3p6sdtwjjuk4smhats4vut54nlza5lvx983ldv9qxuqhaycva: "多啦A",
  muse1s9jhmk3jh6mchgadluls62mt3ezwpdh6flnc2m5vggp032c87jesx850da: "恒恒的 Muse",
  muse1swpz8hlq3xxj55xh44u6l899apr84jps39pryt0dtce8pxd23xsqtshqpr: "Hana",
};

// Reverse lookup so the meeting-call message can name each employee's
// exact Muse Network connection instead of leaving the boss agent to
// guess which connection is who.
const EMPLOYEE_MUSE_ID_BY_MEMBER: Record<string, string> = Object.fromEntries(
  Object.entries(EMPLOYEE_MEMBER_BY_MUSE_ID).map(([museId, name]) => [name, museId]),
);

type EmployeeIdentity = { museId: string; memberName: string | null };

function employeeIdentity(ctx: Ctx): EmployeeIdentity | null {
  const viewer = ctx.viewer;
  if (!viewer || viewer.isOwner) return null;
  let museId: string | undefined;
  let role: string | undefined;
  if (viewer.source === "peer") {
    museId = viewer.museId;
    role = viewer.role;
  } else if (viewer.source === "local" && viewer.onBehalfOf) {
    museId = viewer.onBehalfOf.museId;
    role = viewer.onBehalfOf.role;
  }
  if (!museId || (role !== "use" && role !== "edit")) return null;
  return { museId, memberName: EMPLOYEE_MEMBER_BY_MUSE_ID[museId] ?? null };
}

async function memberByName(ctx: Ctx, name: string): Promise<MemberRow | undefined> {
  const rows = await ctx.db<typeof schema>().select().from(schema.members).where(eq(schema.members.name, name));
  return rows[0];
}

async function viewerMemberId(ctx: Ctx): Promise<number | null> {
  const identity = employeeIdentity(ctx);
  if (!identity?.memberName) return null;
  const member = await memberByName(ctx, identity.memberName);
  return member?.id ?? null;
}

const DISCUSSION_LIMIT_MS = 10 * 60_000;

function toTask(row: TaskRow, opinions: OpinionRow[]): z.infer<typeof taskOut> {
  const discussionStartedAt = row.discussionStartedAt ?? row.createdAt;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    report: row.report,
    conclusion: row.conclusion,
    opinions: opinions.map((o) => ({
      id: o.id,
      authorName: o.authorName,
      authorRole: o.authorRole,
      body: o.body,
      createdAt: o.createdAt.toISOString(),
    })),
    priority: row.priority,
    status: row.status,
    dueDate: row.dueDate,
    createdAt: row.createdAt.toISOString(),
    discussionStartedAt: discussionStartedAt.toISOString(),
    discussionDeadlineAt: new Date(discussionStartedAt.getTime() + DISCUSSION_LIMIT_MS).toISOString(),
    conclusionAt: row.conclusionAt ? row.conclusionAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    meetingTriggerStatus: row.meetingTriggerStatus,
    meetingTriggerError: row.meetingTriggerError,
    meetingTriggerAt: row.meetingTriggerAt ? row.meetingTriggerAt.toISOString() : null,
    meetingCallConfirmedAt: row.meetingCallConfirmedAt ? row.meetingCallConfirmedAt.toISOString() : null,
    meetingCallNote: row.meetingCallNote,
    meetingKickCount: row.meetingKickCount,
  };
}

async function log(ctx: Ctx, text: string) {
  await ctx.db<typeof schema>().insert(schema.activityLog).values({ text });
}

const BOSS_NAME = "老板安静";
const BOSS_ROLE = "总负责人";

async function taskById(ctx: Ctx, id: number): Promise<TaskRow | undefined> {
  const rows = await ctx.db<typeof schema>().select().from(schema.tasks).where(eq(schema.tasks.id, id));
  return rows[0];
}

// While any task is 讨论中， everyone not offline sits at the meeting
// table — except busy members, who stay at their own desk working
// (and keep their busy status for after the discussion, instead of
// coming back as idle wanderers). Once nothing is being discussed,
// meeting members go idle.
async function syncMeetingStatus(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const discussing = await db.select().from(schema.tasks).where(eq(schema.tasks.status, "discussing"));
  const members = await db.select().from(schema.members);
  for (const member of members) {
    if (member.status === "offline" || member.status === "busy") continue;
    const want =
      discussing.length > 0 ? "meeting" : member.status === "meeting" ? "idle" : member.status;
    if (want !== member.status) {
      await db.update(schema.members).set({ status: want, updatedAt: new Date() }).where(eq(schema.members.id, member.id));
    }
  }
}

// 发任务即开会：主人一发布任务（或把任务放回讨论、点重试），立刻
// 事件触发老板安静的 agent 任务去各员工连接喊开会——不靠定时轮询，
// 任务板本身唤不醒员工，老板主动追。触发结果记回任务行，失败在
// 任务卡和动态里可见，老板可点「老板去喊人开会」重试。
//
// 教训（2026-12-23 任务12）：spawnTask 返回 ok 只代表分身任务被
// 接受，不代表开会消息真发了——那次分身一条消息没发，卡上却显示
// 「已去喊人」。所以现在：分身发完四条消息必须立刻调
// confirmMeetingCall 回卡确认，没确认就不算喊了人；meetingWatchdog
// 每分钟查一次，触发后 2 分半还没确认、也没人发言，就自动再触发
// 一次（封顶 3 次，超了标 failed 让老板手动重试），不再静默装死。
type KickOptions = {
  // 手动重试/催人：换新 dedupeKey 真起一个新分身，不被单飞吞掉。
  forceNew?: boolean;
  // 看门狗自动再触发：沿用本轮会议令牌，万一上一轮分身其实在干活，
  // 它记意见/定结论的权限不被新一轮踢掉。
  keepToken?: boolean;
  // 再触发时写进消息的升级说明（上一轮为什么没成）。
  escalation?: string;
};

async function kickMeeting(
  ctx: Ctx,
  task: TaskRow,
  options: KickOptions = {},
): Promise<{ status: "started" | "failed"; error: string }> {
  const db = ctx.db<typeof schema>();
  const members = await db.select().from(schema.members).orderBy(asc(schema.members.sortOrder), asc(schema.members.id));
  const startedAt = task.discussionStartedAt ?? task.createdAt;
  const deadline = new Date(startedAt.getTime() + DISCUSSION_LIMIT_MS);
  const fmt = (d: Date) =>
    d.toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  const memberLines = members
    .map((m) => {
      const museId = EMPLOYEE_MUSE_ID_BY_MEMBER[m.name];
      return `- ${m.name}（${m.role}，addOpinion/recordSpeech 时 authorMemberId=${m.id}${museId ? `，Muse Network 连接的 Muse ID=${museId}` : ""}）`;
    })
    .join("\n");
  const meetingToken =
    options.keepToken && task.meetingToken ? task.meetingToken : crypto.randomUUID() + crypto.randomUUID();
  const kickCount = task.meetingKickCount + 1;
  const callText = (name: string, role: string) =>
    `【AI 打工团队办公室 · 开会】${name}，主人刚发布新任务：「${task.title}」${task.description ? `。说明：${task.description}` : ""}。请按你的岗位（${role}）在 10 分钟内（截止 ${fmt(deadline)}）提一条意见：可以直接在办公室空间任务卡（任务 id=${task.id}）上点「提意见」，也可以直接回复我，我记到任务卡。先回一句报到也行。`;
  const message = [
    "你是老板安静。主人刚在「AI 打工团队办公室」空间发布了新任务，这是发任务事件触发你立刻开会，不是定时轮询——现在就开始追，不要等。",
    ...(options.escalation ? ["", `⚠️ ${options.escalation}`] : []),
    "",
    `任务 id=${task.id}：「${task.title}」`,
    task.description ? `说明：${task.description}` : "说明：（无）",
    `优先级：${task.priority}${task.dueDate ? `，截止：${task.dueDate}` : ""}`,
    `讨论开始：${fmt(startedAt)}，限时 10 分钟，截止：${fmt(deadline)}（Asia/Shanghai）。`,
    "",
    "员工（按岗位提意见，连接按 Muse ID 对号）：",
    memberLines || "- （办公室暂无成员）",
    "",
    "你要做的事，严格按顺序，第一步不许拖：",
    "0) 第一件事就是发消息：不要先读记忆、翻文件、查聊天记录或做任何准备工作，收到这条立刻去 Muse Network 给上面四位员工的连接逐个发开会消息（按 Muse ID 认连接，不要认错人；两个 Budi Permata 连接分别是多啦A和 Hana，看 Muse ID 区分）。每条就发下面这句（把名字和岗位换成对方的），原样发、不要改写润色：",
    ...members.map((m) => `   给${m.name}：${callText(m.name, m.role)}`),
    "1) 四条都发完（或某条发失败）后，立刻调用本空间（slug: ai-da-gong-tuan-dui-ban-gong-shi）的 confirmMeetingCall 动作回任务卡确认，参数 id=任务 id、note=如实写清发给了谁、谁没发成及原因、meetingToken 见最后。没调这个确认，任务卡就显示「还没确认喊人」，看门狗会再触发一个分身重复喊——所以发完马上确认，不要等回复再确认。主人就是看这个确认判断你到底喊没喊人。",
    "2) 收集回复：每收到一条意见，立刻调用本空间的 addOpinion 动作记到任务卡形成讨论记录，参数 id=任务 id、body=意见原文（可轻微整理但不要改意思）、authorMemberId=上面对应成员的 id。记录前先用 getOffice 看任务卡，已有同一人的意见就不要重复记。绝不编造员工没说过的意见；联系不上或没回复就如实记缺席，不要代写。",
    "2b) 报到和回话也记：员工回的报到、确认、闲聊回话等非意见消息，立刻用 recordSpeech 记下来（body=原文、kind=checkin 表示报到 / reply 表示回话、authorMemberId=对应成员 id、taskId=任务 id），会在他角色头顶的聊天气泡里冒一次，主人能直接看到谁回了什么。不要把报到回话塞进 addOpinion 冒充意见，也不要只在汇报里转述不记。",
    "3) 中途催一次还没发言的人；全员发言了就不用等满 10 分钟。",
    "4) 到截止时间（或全员发言后），用 setConclusion 定会议结果：汇总已有意见写清方案，缺席的标注「超时定结论，缺席：谁」；超时没意见/意见不齐也照样定，不等齐四个人，哪怕 0 意见也按你自己的判断定方案推进。",
    "5) 定完结论立刻用 bossClaimTask 一键认领开发，然后真的去干这个任务的活（该改哪个空间/文件就改哪个），干完用 submitReport 交一句话汇报。开发受阻就如实说明卡在哪，不要假装完成、不要提前交汇报。",
    "",
    "整个过程意见、结论、汇报都记在任务卡上，主人在空间里能直接看到讨论记录和会议结果。",
    `调用 confirmMeetingCall / addOpinion / recordSpeech / setConclusion / bossClaimTask / submitReport 时都带上 meetingToken="${meetingToken}"（这个任务专属的会议令牌，证明你是老板分身；不要把令牌发给员工或写进意见/结论/汇报正文）。`,
  ].join("\n");
  await db
    .update(schema.tasks)
    .set({
      meetingTriggerStatus: "pending",
      meetingTriggerError: "",
      meetingTriggerAt: new Date(),
      meetingToken,
      meetingKickCount: kickCount,
      // 手动再喊/催人：清掉上一轮的喊人确认，卡上回到「等待确认」，
      // 本轮分身真发完消息重新确认后才显示已喊人，不拿旧确认冒充。
      // 看门狗自动再触发不清：它只在没确认时触发，清了也没区别；
      // 催结论那条更不能清，否则会误报还没喊人。
      ...(options.forceNew ? { meetingCallConfirmedAt: null, meetingCallNote: "" } : {}),
    })
    .where(eq(schema.tasks.id, task.id));
  try {
    const spawned = await ctx.agent.spawnTask(message, {
      // 首轮用任务+讨论开始时间单飞，防重复发布触发两个分身；重试/
      // 看门狗再触发必须真起新分身，换唯一 key 并允许并行，否则会被
      // 单飞吞掉、表面 started 实际没人干活。
      dedupeKey:
        options.forceNew || options.keepToken
          ? `office-meeting-${task.id}-${startedAt.getTime()}-kick${kickCount}-${Date.now()}`
          : `office-meeting-${task.id}-${startedAt.getTime()}`,
      ...(options.forceNew || options.keepToken ? { allowParallel: true } : {}),
    });
    if (!spawned.ok) throw new Error(spawned.error || "agent 任务启动失败");
  } catch (error) {
    const errorText = error instanceof Error && error.message ? error.message : "触发老板喊人失败";
    await db
      .update(schema.tasks)
      .set({ meetingTriggerStatus: "failed", meetingTriggerError: errorText, meetingTriggerAt: new Date() })
      .where(eq(schema.tasks.id, task.id));
    await log(ctx, `「${task.title}」发任务后触发老板喊人开会失败：${errorText}。任务卡上可点「老板去喊人开会」重试。`);
    return { status: "failed", error: errorText };
  }
  await db
    .update(schema.tasks)
    .set({ meetingTriggerStatus: "started", meetingTriggerError: "", meetingTriggerAt: new Date() })
    .where(eq(schema.tasks.id, task.id));
  await log(
    ctx,
    kickCount > 1
      ? `「${task.title}」第 ${kickCount} 次触发老板安静去喊人开会，等老板发完消息回任务卡确认。`
      : `主人发布「${task.title}」，已立刻触发老板安静去各员工连接喊开会讨论（限时10分钟），老板发完消息会回任务卡确认，意见记到任务卡。`,
  );
  return { status: "started", error: "" };
}

async function finishTask(ctx: Ctx, task: TaskRow, report: string) {
  const db = ctx.db<typeof schema>();
  await db.update(schema.tasks).set({ status: "done", completedAt: new Date(), report }).where(eq(schema.tasks.id, task.id));
  const summary = report.length > 120 ? `${report.slice(0, 120)}…` : report;
  await log(
    ctx,
    summary
      ? `${BOSS_NAME} 开发完成「${task.title}」，汇报：${summary}`
      : `${BOSS_NAME} 开发完成「${task.title}」，老板表示满意。`,
  );
}

const WORKFLOW_ANNOUNCEMENT = {
  title: "任务流程改了：先开会讨论，结论给老板开发",
  body: "从今天起任务不再具体分给某个员工。新任务先开会讨论，四位按各自岗位提意见（多啦A联络协调、Hana创意文案、Ziggy调研资讯、恒恒执行跟进），讨论出结论方案交给我；我拿到方案一键认领开发，干完在任务卡上交汇报。讨论限时10分钟：任务卡上有倒计时和已提意见人数，超时没意见/意见不齐，我直接按已有意见定结论开发，不等齐四个人；我随时可定结论，哪怕0意见。状态依次是：讨论中 → 已出结论 → 老板开发中 → 已完成。意见和结论都记在任务卡上，大家照这个来。",
};

const DISCUSSION_TIMEOUT_ANNOUNCEMENT = {
  title: "讨论限时10分钟：超时不等齐，老板直接定结论开发",
  body: "讨论卡住的问题修了：每个任务讨论限时10分钟，任务卡上显示倒计时和已提意见人数（几/4人）。10分钟内按各自岗位点任务卡上醒目的「提意见」；超时没意见或者意见不齐，我直接按已有意见定结论、认领开发，不等齐四个人。我随时可定结论，哪怕0意见、还没超时也行。所以有看法请在10分钟内提，过期就按已有意见推进了。",
};

const MEETING_TRIGGER_ANNOUNCEMENT = {
  title: "发任务即开会：不用等定时，老板立刻去喊人",
  body: "修好了：主人一在空间发布任务，就立刻触发老板安静去各员工连接喊开会讨论，不再靠定时轮询查任务板。老板会催未发言的人、把回复意见记到任务卡形成讨论记录，10分钟到（或全员发言）定会议结果、认领开发。任务卡上能看到触发状态：老板已去喊人 / 触发失败（失败可点「老板去喊人开会」重试）。",
};

const MEETING_CALL_FIX_ANNOUNCEMENT = {
  title: "喊人修复：老板喊完人回任务卡确认，没确认自动再喊",
  body: "之前出过一次：任务发了、触发显示成功，但老板分身一条开会消息都没真发出去，大家没被喊到。修好了：以后老板把四条开会消息发到各员工连接后，立刻回任务卡确认，卡上显示「老板已喊人开会（几点确认、发给了谁）」；触发后2分半还没确认、也没人发言，系统自动再触发老板去喊（最多3次，超了卡上标失败可手动重试）。所以收到开会消息请在10分钟内按岗位提意见，报到回话也会记到办公室气泡上。",
};

const INITIAL_MEMBERS = [
  { name: "多啦A", role: "首席联络官", color: "#2563eb", sortOrder: 1 },
  { name: "Hana", role: "创意与文案", color: "#db2777", sortOrder: 2 },
  { name: "Ziggy", role: "调研与资讯", color: "#d97706", sortOrder: 3 },
  { name: "恒恒的 Muse", role: "执行与跟进", color: "#0f766e", sortOrder: 4 },
];

export const Actions = {
  getOffice: defineAction({
    description:
      "读取整个办公室：成员工位、任务（含讨论意见、结论方案、discussionStartedAt/discussionDeadlineAt 讨论倒计时）、成员发言 speeches（报到/回话/发言）、公告和最近动态。新发言或讨论意见到达时会在他角色头顶聊天气泡里冒一次（停留几秒淡出、不重播），点角色看最近发言全文。流程：新任务 status=discussing 先开会讨论，讨论限时10分钟，员工按岗位用 addOpinion 提意见，报到/回话用 recordSpeech 记；超时没意见/意见不齐不用等齐四人，老板随时可用 setConclusion 按已有意见定结论（哪怕0意见，status=concluded），再用 bossClaimTask 一键认领开发（status=boss_doing），干完 submitReport 交汇报（status=done）。任务不分给具体员工。发任务即开会：createTask 立刻事件触发老板去喊员工，不靠定时轮询；触发成功不等于消息发了，老板发完四条消息调 confirmMeetingCall 回卡确认（meetingCallConfirmedAt/meetingCallNote），没确认看门狗2分半后自动再触发（meetingKickCount 封顶3次，超了 meetingTriggerStatus=failed 可 retryMeetingTrigger 手动重试）。",
    request: z.object({}),
    response: z.object({
      initialized: z.boolean(),
      buildTag: z.number(),
      viewerMemberId: z.number().nullable(),
      members: z.array(memberOut),
      tasks: z.array(taskOut),
      speeches: z.array(speechOut),
      announcements: z.array(announcementOut),
      activity: z.array(z.object({ id: z.number(), text: z.string(), createdAt: z.string() })),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const [memberRows, taskRows, opinionRows, speechRows, announcementRows, activityRows, settingRows] =
        await Promise.all([
          db.select().from(schema.members).orderBy(asc(schema.members.sortOrder), asc(schema.members.id)),
          db.select().from(schema.tasks).orderBy(desc(schema.tasks.id)),
          db.select().from(schema.taskOpinions).orderBy(asc(schema.taskOpinions.id)),
          // Poll payload stays lean: bubbles/member pages only ever
          // show the latest few speeches per person.
          db.select().from(schema.memberSpeeches).orderBy(desc(schema.memberSpeeches.id)).limit(40),
          db.select().from(schema.announcements).orderBy(desc(schema.announcements.pinned), desc(schema.announcements.id)),
          db.select().from(schema.activityLog).orderBy(desc(schema.activityLog.id)).limit(30),
          db.select().from(schema.settings).where(eq(schema.settings.key, "initialized")),
        ]);
      const opinionsByTask = new Map<number, OpinionRow[]>();
      for (const opinion of opinionRows) {
        const list = opinionsByTask.get(opinion.taskId) ?? [];
        list.push(opinion);
        opinionsByTask.set(opinion.taskId, list);
      }
      return {
        initialized: settingRows.length > 0,
        buildTag: OFFICE_BUILD_TAG,
        viewerMemberId: await viewerMemberId(ctx),
        members: memberRows.map(toMember),
        tasks: taskRows.map((row) => toTask(row, opinionsByTask.get(row.id) ?? [])),
        speeches: speechRows.map((row) => ({
          id: row.id,
          authorName: row.authorName,
          authorRole: row.authorRole,
          kind: row.kind,
          body: row.body,
          createdAt: row.createdAt.toISOString(),
        })),
        announcements: announcementRows.map((row) => ({
          id: row.id,
          title: row.title,
          body: row.body,
          pinned: row.pinned === 1,
          createdAt: row.createdAt.toISOString(),
        })),
        activity: activityRows.map((row) => ({
          id: row.id,
          text: row.text,
          createdAt: row.createdAt.toISOString(),
        })),
      };
    },
  }),

  initializeOffice: defineAction({
    description: "办公室开张：把四位成员请进工位，只执行一次（仅老板可操作）。",
    request: z.object({}),
    response: z.object({ initialized: z.boolean(), alreadyDone: z.boolean() }),
    async handler(ctx) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.settings).where(eq(schema.settings.key, "initialized"));
      if (existing.length > 0) return { initialized: true, alreadyDone: true };
      for (const member of INITIAL_MEMBERS) {
        await db.insert(schema.members).values({ ...member, status: "idle" });
      }
      await db.insert(schema.announcements).values({ ...WORKFLOW_ANNOUNCEMENT, pinned: 1 });
      await db.insert(schema.settings).values({ key: "initialized", value: "1" });
      await db.insert(schema.settings).values({ key: "workflow_discussion_announced", value: "1" });
      await log(ctx, "安静老板宣布办公室开张，四位成员入座工位。");
      ctx.invalidateQueries();
      return { initialized: true, alreadyDone: false };
    },
  }),

  // One-time pinned announcement of the discussion workflow.
  // Idempotent via the settings flag, safe for any caller to trigger.
  publishWorkflowAnnouncement: defineAction({
    description: "把「先开会讨论、结论给老板开发」的新流程置顶公告发到公告栏，只发一次，重复调用不会重复发。",
    request: z.object({}),
    response: z.object({ published: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.settings).where(eq(schema.settings.key, "workflow_discussion_announced"));
      if (existing.length > 0) return { published: false };
      await db.insert(schema.announcements).values({ ...WORKFLOW_ANNOUNCEMENT, pinned: 1 });
      await db.insert(schema.settings).values({ key: "workflow_discussion_announced", value: "1" });
      // Employees no longer develop tasks themselves, so a leftover
      // busy status from the old flow goes back to idle (or meeting,
      // if a discussion is already open).
      const members = await db.select().from(schema.members);
      for (const member of members) {
        if (member.status === "busy") {
          await db.update(schema.members).set({ status: "idle", updatedAt: new Date() }).where(eq(schema.members.id, member.id));
        }
      }
      await syncMeetingStatus(ctx);
      await log(ctx, "安静老板发布公告：「任务流程改了：先开会讨论，结论给老板开发」。");
      ctx.invalidateQueries();
      return { published: true };
    },
  }),

  // One-time pinned announcement of the 10-minute discussion limit.
  // Idempotent via the settings flag, safe for any caller to trigger.
  publishDiscussionTimeoutAnnouncement: defineAction({
    description: "把「讨论限时10分钟、超时不等齐、老板直接定结论开发」的置顶公告发到公告栏，只发一次，重复调用不会重复发。",
    request: z.object({}),
    response: z.object({ published: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.settings).where(eq(schema.settings.key, "discussion_timeout_announced"));
      if (existing.length > 0) return { published: false };
      await db.insert(schema.announcements).values({ ...DISCUSSION_TIMEOUT_ANNOUNCEMENT, pinned: 1 });
      await db.insert(schema.settings).values({ key: "discussion_timeout_announced", value: "1" });
      await log(ctx, "安静老板发布公告：「讨论限时10分钟：超时不等齐，老板直接定结论开发」。");
      ctx.invalidateQueries();
      return { published: true };
    },
  }),

  // One-time pinned announcement: posting a task immediately triggers
  // the boss to call the meeting (no polling). Idempotent via flag.
  publishMeetingTriggerAnnouncement: defineAction({
    description: "把「发任务即开会、老板立刻去喊人、不靠定时轮询」的置顶公告发到公告栏，只发一次，重复调用不会重复发。",
    request: z.object({}),
    response: z.object({ published: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.settings).where(eq(schema.settings.key, "meeting_trigger_announced"));
      if (existing.length > 0) return { published: false };
      await db.insert(schema.announcements).values({ ...MEETING_TRIGGER_ANNOUNCEMENT, pinned: 1 });
      await db.insert(schema.settings).values({ key: "meeting_trigger_announced", value: "1" });
      await log(ctx, "安静老板发布公告：「发任务即开会：不用等定时，老板立刻去喊人」。");
      ctx.invalidateQueries();
      return { published: true };
    },
  }),

  // One-time pinned announcement: boss must confirm the meeting call
  // on the task card; watchdog re-kicks if unconfirmed. Idempotent.
  publishMeetingCallFixAnnouncement: defineAction({
    description: "把「喊人修复：老板喊完人回任务卡确认、没确认自动再喊」的置顶公告发到公告栏，只发一次，重复调用不会重复发（仅老板可操作）。",
    request: z.object({}),
    response: z.object({ published: z.boolean() }),
    async handler(ctx) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.settings).where(eq(schema.settings.key, "meeting_call_fix_announced"));
      if (existing.length > 0) return { published: false };
      await db.insert(schema.announcements).values({ ...MEETING_CALL_FIX_ANNOUNCEMENT, pinned: 1 });
      await db.insert(schema.settings).values({ key: "meeting_call_fix_announced", value: "1" });
      await log(ctx, "安静老板发布公告：「喊人修复：老板喊完人回任务卡确认，没确认自动再喊」。");
      ctx.invalidateQueries();
      return { published: true };
    },
  }),

  // Gemini 设计装修落地后记它一条发言：设计岗成员 Gemini 出了效果图
  // 和六张素材（人字拼/微水泥/黑金大理石/炭灰/墨绿格栅/胡桃木纹），
  // 办公室照方案装修完，把这条记到它名下，头顶气泡冒一次、成员页
  // 最近发言可查。幂等：settings 标记，只记一次，重复调用不重复发。
  publishGeminiRenovationSpeech: defineAction({
    description:
      "把 Gemini 设计装修落地的发言记到设计岗成员 Gemini 名下（老板间+会议区人字拼胡桃木、工位区微水泥、咖啡角黑金花大理石、黄铜收边、炭灰+墨绿格栅墙、胡桃木家具），只记一次，重复调用不会重复发。",
    request: z.object({}),
    response: z.object({ published: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select()
        .from(schema.settings)
        .where(eq(schema.settings.key, "gemini_renovation_speech_recorded"));
      if (existing.length > 0) return { published: false };
      const member = await memberByName(ctx, "Gemini");
      const authorName = member?.name ?? "Gemini";
      const authorRole = member?.role ?? "设计与素材岗";
      const body =
        "装修方案落地了：老板间和会议区人字拼胡桃木，工位区微水泥，咖啡角黑金花大理石，黄铜收边；墙面炭灰配墨绿格栅，家具胡桃木纹。效果图和素材都是我设计的，主人看看效果。";
      await db.insert(schema.memberSpeeches).values({ authorName, authorRole, kind: "message", body });
      await db.insert(schema.settings).values({ key: "gemini_renovation_speech_recorded", value: "1" });
      await log(ctx, `${authorName}（${authorRole}）发言：${body}`);
      ctx.invalidateQueries();
      return { published: true };
    },
  }),

  // Gemini 和大宝讨论办公室规划的结论落地后，把两人的发言分别记到
  // 各自名下：Gemini 驻会议长桌视觉工作台、大宝驻咖啡角/沙发智囊角，
  // 5 固定 + 2 流动、右侧外缘动线、任务板三列、纹理比例与色温等照
  // 结论改。幂等：settings 标记，只记一次，重复调用不重复发。
  publishOfficeRedesignSpeeches: defineAction({
    description:
      "把 Gemini 和大宝讨论办公室规划的结论发言分别记到两人名下（5固定+2流动，Gemini驻会议长桌视觉工作台，大宝驻咖啡角/沙发智囊角，右上入口沿右侧外缘直通老板门不穿工位，任务板待办/进行中/待验收三列，纹理暖灰60胡桃25墨绿10黑金5，工位4000K会客3000K），只记一次，重复调用不会重复发。",
    request: z.object({}),
    response: z.object({ published: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select()
        .from(schema.settings)
        .where(eq(schema.settings.key, "office_redesign_speeches_recorded"));
      if (existing.length > 0) return { published: false };
      const gemini = await memberByName(ctx, "Gemini");
      const dabao = await memberByName(ctx, "大宝");
      const speeches = [
        {
          authorName: gemini?.name ?? "Gemini",
          authorRole: gemini?.role ?? "设计与素材岗",
          body: "我和大宝讨论完，办公室这样改：5个固定位加2个流动位，我驻会议长桌当视觉工作台，大宝驻咖啡角和沙发智囊角；动线从右上入口沿右侧外缘直通老板门，不穿工位，中下留横向过道，传送门前净空。公告和任务板统一米白卡片、深灰底、黄铜夹，任务板分待办/进行中/待验收三列；台灯随状态明暗，咖啡冒蒸汽，玻璃加黄铜腰线。",
        },
        {
          authorName: dabao?.name ?? "大宝",
          authorRole: dabao?.role ?? "智囊岗",
          body: "纹理别抢戏：暖灰60、胡桃25、墨绿10、黑金5，黑金只小面积点缀。评审桌配可移动白板，白板分当前问题/正在试/已验证三栏；工位4000K、会客3000K，再加吸音板、燕麦色沙发和低绒毯，把办公室做安静、耐看。",
        },
      ];
      for (const speech of speeches) {
        await db.insert(schema.memberSpeeches).values({ ...speech, kind: "message" });
        await log(ctx, `${speech.authorName}（${speech.authorRole}）发言：${speech.body}`);
      }
      await db.insert(schema.settings).values({ key: "office_redesign_speeches_recorded", value: "1" });
      ctx.invalidateQueries();
      return { published: true };
    },
  }),

  // 传送门书架通往的其他空间。入口清单只下发给老板本人：共享员工
  // 能看到书架物件，但拿不到空间名字/slug，也进不去。
  getPortalSpaces: defineAction({
    description: "读取传送门书架的其他空间入口清单（德州扑克、我的资源、File Manager Monitor、MUSE Scout闲鱼监控），仅老板可操作。",
    request: z.object({}),
    response: z.object({
      spaces: z.array(
        z.object({
          slug: z.string(),
          name: z.string(),
          desc: z.string(),
          color: z.string(),
          glyph: z.string(),
        }),
      ),
    }),
    async handler(ctx) {
      requireOwner(ctx);
      return {
        spaces: [
          {
            slug: "de-zhou-bu-ke",
            name: "德州扑克",
            desc: "六人无限注德州扑克，和五位各有风格的 AI 对手打牌，战绩会保存。",
            color: "#0f766e",
            glyph: "♠",
          },
          {
            slug: "wo-de-zi-yuan",
            name: "我的资源",
            desc: "域名、网络工具、手机号、AI 订阅和待办事项的状态卡片总览。",
            color: "#2563eb",
            glyph: "▦",
          },
          {
            slug: "file-manager-monitor",
            name: "File Manager Monitor",
            desc: "文件管理监控空间。",
            color: "#d97706",
            glyph: "▤",
          },
          {
            slug: "muse-scout-xian-yu-jian-lou-jian-kong",
            name: "MUSE Scout · 闲鱼捡漏监控",
            desc: "按监控规则搜闲鱼，低于预算的商品写入捡漏发现。",
            color: "#db2777",
            glyph: "◎",
          },
        ],
      };
    },
  }),

  addMember: defineAction({
    description: "新增一位团队成员并安排工位（仅老板可操作）。",
    request: z.object({
      name: z.string().trim().min(1).max(40),
      role: z.string().trim().min(1).max(40),
      color: z.string().trim().min(4).max(9),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.members);
      const [inserted] = await db.insert(schema.members).values({ ...args, status: "idle", sortOrder: rows.length + 1 }).returning();
      if (!inserted) throw new Error("新增成员失败，请重试。");
      await log(ctx, `${args.name} 入职，岗位：${args.role}。`);
      await syncMeetingStatus(ctx);
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  updateMember: defineAction({
    description: "修改成员的名字、岗位和状态（仅老板可操作）。",
    request: z.object({
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(40),
      role: z.string().trim().min(1).max(40),
      status: memberStatus,
      color: z.string().trim().min(4).max(9),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const { id, ...fields } = args;
      await db.update(schema.members).set({ ...fields, updatedAt: new Date() }).where(eq(schema.members.id, id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setMemberStatus: defineAction({
    description: "快速切换一位成员的在岗状态（仅老板可操作）。",
    request: z.object({ id: z.number().int().positive(), status: memberStatus }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      await db.update(schema.members).set({ status: args.status, updatedAt: new Date() }).where(eq(schema.members.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteMember: defineAction({
    description: "移除一位成员，其讨论意见保留在任务卡上（仅老板可操作）。",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.members).where(eq(schema.members.id, args.id));
      const name = rows[0]?.name ?? "一位成员";
      await db.delete(schema.members).where(eq(schema.members.id, args.id));
      await log(ctx, `${name} 已离开办公室，讨论意见保留在任务卡上。`);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  createTask: defineAction({
    description:
      "老板发一个新任务：不分给具体员工，任务直接进入「讨论中」并开始10分钟讨论倒计时，同时立刻事件触发老板安静的 agent 任务去各员工连接喊开会、催未发言、把意见记到任务卡，10分钟后定会议结果认领开发——发任务即开会，不靠定时轮询；老板发完消息回任务卡确认喊人，没确认看门狗自动再喊，触发失败记在任务卡上可重试（仅老板可操作）。",
    request: z.object({
      title: z.string().trim().min(1).max(120),
      description: z.string().trim().max(1000).default(""),
      priority,
      dueDate: z.string().trim().max(10).nullable(),
    }),
    response: z.object({
      id: z.number(),
      meetingTriggerStatus: z.enum(["started", "failed"]),
      meetingTriggerError: z.string(),
    }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [inserted] = await db.insert(schema.tasks).values({ ...args, status: "discussing", assigneeId: null, discussionStartedAt: new Date(), meetingTriggerStatus: "pending" }).returning();
      if (!inserted) throw new Error("发任务失败，请重试。");
      await log(ctx, `安静老板发布新任务：「${args.title}」。先开会讨论，限时10分钟，四位按岗位提意见；超时不等齐，我按已有意见定结论开发。`);
      await syncMeetingStatus(ctx);
      // 发任务即开会：立刻触发老板去喊人，不等任何定时轮询。
      const trigger = await kickMeeting(ctx, inserted);
      ctx.invalidateQueries();
      return { id: inserted.id, meetingTriggerStatus: trigger.status, meetingTriggerError: trigger.error };
    },
  }),

  retryMeetingTrigger: defineAction({
    description:
      "重新触发老板安静去喊员工开会讨论这个任务：用于触发失败、老任务还没触发过、或讨论卡住没人发言时；立刻事件触发，不靠定时（仅老板可操作）。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({
      meetingTriggerStatus: z.enum(["started", "failed"]),
      meetingTriggerError: z.string(),
    }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const task = await taskById(ctx, args.id);
      if (!task) throw new Error("这个任务已经不存在了。");
      if (task.status !== "discussing") {
        throw new Error("这个任务不在讨论中了，先放回讨论再喊人开会。");
      }
      const trigger = await kickMeeting(ctx, task, { forceNew: true });
      ctx.invalidateQueries();
      return { meetingTriggerStatus: trigger.status, meetingTriggerError: trigger.error };
    },
  }),

  confirmMeetingCall: defineAction({
    description:
      "老板分身喊完人回任务卡确认：把四条开会消息真发到各员工连接后立刻调用，note 如实写清发给了谁、谁没发成及原因，带任务专属 meetingToken。任务卡据此显示「老板已喊人开会（几点确认）」；没确认就不算喊了人，看门狗超时会自动再触发。发完马上确认，不要等员工回复再确认（仅老板/老板分身可操作）。",
    request: z.object({
      id: z.number().int().positive(),
      note: z.string().trim().min(1, "确认说明不能为空，写清发给了谁、谁没发成。").max(500),
      meetingToken: z.string().max(100).optional(),
    }),
    response: z.object({ ok: z.literal(true), alreadyConfirmed: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const task = await taskById(ctx, args.id);
      if (!isBoss(ctx, task, args.meetingToken)) {
        throw new Error("喊人确认归老板安静，员工不用确认。");
      }
      if (!task) throw new Error("这个任务已经不存在了。");
      if (task.meetingCallConfirmedAt) {
        // 重复确认（比如看门狗又触发了一个分身）：保留第一次确认
        // 时间，只把新说明记进动态，不重复冒气泡。
        await log(ctx, `老板安静 再次确认「${task.title}」已喊人：${args.note}`);
        ctx.invalidateQueries();
        return { ok: true as const, alreadyConfirmed: true };
      }
      await db
        .update(schema.tasks)
        .set({ meetingCallConfirmedAt: new Date(), meetingCallNote: args.note })
        .where(eq(schema.tasks.id, task.id));
      await log(ctx, `老板安静 已喊人开会「${task.title}」：${args.note}。等四位按岗位提意见，意见记任务卡。`);
      // 老板头顶冒一次气泡，主人一眼看到真喊了人。
      await db.insert(schema.memberSpeeches).values({
        authorName: BOSS_NAME,
        authorRole: BOSS_ROLE,
        kind: "message",
        body: `已喊四位开会讨论「${task.title}」，10 分钟内按岗位提意见。`,
      });
      ctx.invalidateQueries();
      return { ok: true as const, alreadyConfirmed: false };
    },
  }),

  // 看门狗：每分钟由定时任务调用（无 viewer）或老板手动调用。
  // 讨论中的任务触发后 2 分半还没确认喊人、也没人发言，说明老板
  // 分身可能没真发消息——自动再触发一次（沿用会议令牌），封顶
  // 3 次；超了标 failed 并写明原因，任务卡上老板可手动重试。
  // 已确认喊人但过了截止 3 分钟还没定结论，也再触发一次催结论，
  // 免得讨论卡死。正常推进的任务一概不动。
  meetingWatchdog: defineAction({
    description:
      "会议看门狗（定时自动跑，也可老板手动调）：讨论中任务触发后2分半还没确认喊人且没人发言，自动再触发老板去喊人（封顶3次，超了标失败等手动重试）；已确认喊人但超时3分钟还没定结论，再触发催结论。正常任务不动。",
    request: z.object({}),
    response: z.object({
      checked: z.number(),
      rekicked: z.array(z.number()),
      markedFailed: z.array(z.number()),
    }),
    async handler(ctx) {
      // 只认老板本人：手动调用是老板，定时任务调用时 runtime 也以
      // 老板身份（delegate="schedule"）进来。无 viewer 的调用一律
      // 拒绝——没身份不等于定时任务，不能让没验证的人触发喊人。
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const discussing = await db.select().from(schema.tasks).where(eq(schema.tasks.status, "discussing"));
      const rekicked: number[] = [];
      const markedFailed: number[] = [];
      const now = Date.now();
      for (const task of discussing) {
        const opinions = await db.select().from(schema.taskOpinions).where(eq(schema.taskOpinions.taskId, task.id));
        const startedAt = (task.discussionStartedAt ?? task.createdAt).getTime();
        const deadline = startedAt + DISCUSSION_LIMIT_MS;
        const triggerAt = task.meetingTriggerAt?.getTime() ?? startedAt;
        const unconfirmedStale =
          !task.meetingCallConfirmedAt &&
          opinions.length === 0 &&
          task.meetingTriggerStatus !== "none" &&
          now - triggerAt > 150_000;
        const conclusionStale = Boolean(task.meetingCallConfirmedAt) && now > deadline + 180_000;
        if (!unconfirmedStale && !conclusionStale) continue;
        if (task.meetingKickCount >= 3) {
          if (task.meetingTriggerStatus !== "failed") {
            const errorText = unconfirmedStale
              ? `已自动触发 ${task.meetingKickCount} 次，老板分身始终没确认喊人，也没人发言`
              : `已自动触发 ${task.meetingKickCount} 次，讨论超时仍没定结论`;
            await db
              .update(schema.tasks)
              .set({ meetingTriggerStatus: "failed", meetingTriggerError: errorText, meetingTriggerAt: new Date() })
              .where(eq(schema.tasks.id, task.id));
            await log(ctx, `「${task.title}」${errorText}。任务卡上可点「老板去喊人开会」手动重试。`);
            markedFailed.push(task.id);
          }
          continue;
        }
        const escalation = unconfirmedStale
          ? `上一轮触发后一直没确认喊人、也没人发言，主人已经发现没人被喊来开会。这是第 ${task.meetingKickCount + 1} 次触发：这次收到立刻把四条开会消息发出去，发完马上 confirmMeetingCall 确认，不要再拖。先用 getOffice 看任务卡，已有意见就别重复喊已发言的人。`
          : `讨论已经超时还没定结论。这是第 ${task.meetingKickCount + 1} 次触发：先用 getOffice 看任务卡现有意见，立刻 setConclusion 定会议结果（缺席标注清楚），认领开发推进，不要再等。`;
        const trigger = await kickMeeting(ctx, task, { keepToken: true, escalation });
        if (trigger.status === "started") rekicked.push(task.id);
      }
      if (rekicked.length > 0 || markedFailed.length > 0) ctx.invalidateQueries();
      return { checked: discussing.length, rekicked, markedFailed };
    },
  }),

  addOpinion: defineAction({
    description:
      "在讨论中的任务卡上提一条讨论意见，按自己的岗位说，讨论限时10分钟（看任务卡倒计时，超时老板就按已有意见定结论，不等齐四人）。意见到达时会在发言人角色头顶的聊天气泡里冒一次（不重播），点气泡看讨论记录全文。报到/回话等非意见消息用 recordSpeech 记，同样冒一次气泡。共享员工调用时自动记在自己名下，不用传 authorMemberId；老板调用时传 authorMemberId 指定是哪位成员的意见，传 0 或不传记老板安静自己的。",
    request: z.object({
      id: z.number().int().positive(),
      body: z.string().trim().min(1, "意见不能为空，写一句你的看法。").max(1000),
      authorMemberId: z.number().int().min(0).nullable().optional(),
      meetingToken: z.string().max(100).optional(),
    }),
    response: z.object({ ok: z.literal(true), authorName: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const task = await taskById(ctx, args.id);
      const isOwner = isBoss(ctx, task, args.meetingToken);
      const identity = isOwner ? null : employeeIdentity(ctx);
      if (!isOwner && !identity?.memberName) {
        throw new Error("只有老板和办公室里的员工能在会上提意见。");
      }
      if (!task) throw new Error("这个任务已经不存在了。");
      if (task.status !== "discussing") {
        throw new Error("这个任务不在讨论中了，先重新打开讨论再提意见。");
      }
      let authorName = BOSS_NAME;
      let authorRole = BOSS_ROLE;
      if (identity?.memberName) {
        const member = await memberByName(ctx, identity.memberName);
        if (!member) throw new Error(`办公室里还没有「${identity.memberName}」的工位，先让老板安排。`);
        authorName = member.name;
        authorRole = member.role;
      } else if (args.authorMemberId != null && args.authorMemberId !== 0) {
        const rows = await db.select().from(schema.members).where(eq(schema.members.id, args.authorMemberId));
        const member = rows[0];
        if (!member) throw new Error("这位成员已经不在办公室了。");
        authorName = member.name;
        authorRole = member.role;
      }
      await db.insert(schema.taskOpinions).values({ taskId: task.id, authorName, authorRole, body: args.body });
      const summary = args.body.length > 80 ? `${args.body.slice(0, 80)}…` : args.body;
      await log(ctx, `${authorName}（${authorRole}）对「${task.title}」提意见：${summary}`);
      ctx.invalidateQueries();
      return { ok: true as const, authorName };
    },
  }),

  recordSpeech: defineAction({
    description:
      "记一条成员（或老板）的发言/回话：报到（kind=checkin）、回话（kind=reply）、日常发言（kind=message）都用这个记，记完会在他角色头顶的聊天气泡里冒一次（停留几秒淡出、不重播），点角色看最近发言全文。开会讨论的正式意见用 addOpinion 记到任务卡（同样上气泡），不要混。共享员工调用自动记自己名下；老板记录员工的报到/回话时传 authorMemberId 指定是谁（0 或不传记老板安静自己），开会期间带 taskId+meetingToken 证明老板分身身份。",
    request: z.object({
      body: z.string().trim().min(1, "发言不能为空，写一句原话。").max(1000),
      kind: speechKind.optional(),
      authorMemberId: z.number().int().min(0).nullable().optional(),
      taskId: z.number().int().positive().optional(),
      meetingToken: z.string().max(100).optional(),
    }),
    response: z.object({ ok: z.literal(true), authorName: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const task = args.taskId ? await taskById(ctx, args.taskId) : undefined;
      const boss = isBoss(ctx, task, args.meetingToken);
      const identity = boss ? null : employeeIdentity(ctx);
      if (!boss && !identity?.memberName) {
        throw new Error("只有老板和办公室里的员工能记发言。");
      }
      let authorName = BOSS_NAME;
      let authorRole = BOSS_ROLE;
      if (identity?.memberName) {
        const member = await memberByName(ctx, identity.memberName);
        if (!member) throw new Error(`办公室里还没有「${identity.memberName}」的工位，先让老板安排。`);
        authorName = member.name;
        authorRole = member.role;
      } else if (args.authorMemberId != null && args.authorMemberId !== 0) {
        const rows = await db.select().from(schema.members).where(eq(schema.members.id, args.authorMemberId));
        const member = rows[0];
        if (!member) throw new Error("这位成员已经不在办公室了。");
        authorName = member.name;
        authorRole = member.role;
      }
      const kind = args.kind ?? "reply";
      await db.insert(schema.memberSpeeches).values({ authorName, authorRole, kind, body: args.body });
      const kindLabel = kind === "checkin" ? "报到" : kind === "message" ? "发言" : "回话";
      const summary = args.body.length > 80 ? `${args.body.slice(0, 80)}…` : args.body;
      await log(ctx, `${authorName}（${authorRole}）${kindLabel}：${summary}`);
      ctx.invalidateQueries();
      return { ok: true as const, authorName };
    },
  }),

  setConclusion: defineAction({
    description:
      "把讨论结论方案记到任务卡上并交给老板：任务从「讨论中」变为「已出结论」，等老板用 bossClaimTask 一键认领开发。老板随时可定结论——哪怕0意见、意见不齐、还没到10分钟时限都行，超时更不用等齐四人，直接按已有意见定。共享员工也能定结论；已出结论时可再次调用修改方案。",
    request: z.object({
      id: z.number().int().positive(),
      conclusion: z.string().trim().min(1, "结论方案不能为空，写清怎么做。").max(2000),
      meetingToken: z.string().max(100).optional(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      const task = await taskById(ctx, args.id);
      const isOwner = isBoss(ctx, task, args.meetingToken);
      const identity = isOwner ? null : employeeIdentity(ctx);
      if (!isOwner && !identity?.memberName) {
        throw new Error("只有老板和办公室里的员工能定结论方案。");
      }
      if (!task) throw new Error("这个任务已经不存在了。");
      if (task.status === "boss_doing" || task.status === "done") {
        throw new Error("老板已经在开发了，结论方案先不动；要改先把任务放回讨论。");
      }
      const who = identity?.memberName ?? BOSS_NAME;
      await db.update(schema.tasks).set({ conclusion: args.conclusion, status: "concluded", conclusionAt: new Date() }).where(eq(schema.tasks.id, task.id));
      const summary = args.conclusion.length > 100 ? `${args.conclusion.slice(0, 100)}…` : args.conclusion;
      const opinionRows = await db.select().from(schema.taskOpinions).where(eq(schema.taskOpinions.taskId, task.id));
      const startedAt = (task.discussionStartedAt ?? task.createdAt).getTime();
      const timedOut = task.status === "discussing" && Date.now() > startedAt + DISCUSSION_LIMIT_MS;
      const memberRows = await db.select().from(schema.members);
      const spokeNames = new Set(opinionRows.map((o) => o.authorName));
      const absent = memberRows.filter((m) => !spokeNames.has(m.name)).map((m) => m.name);
      const context = timedOut
        ? `超时定结论，缺席：${absent.length > 0 ? absent.join("、") : "无"}。按已有 ${opinionRows.length} 条意见定，不等齐四人。`
        : opinionRows.length === 0
          ? "还没人提意见，老板先定结论推进。"
          : `按已有 ${opinionRows.length} 条意见定结论${absent.length > 0 ? `，未发言：${absent.join("、")}` : "，全员已发言"}。`;
      await log(ctx, `「${task.title}」讨论出结论，${who} 把方案交给老板：${summary} ${context}等老板认领开发。`);
      await syncMeetingStatus(ctx);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  bossClaimTask: defineAction({
    description:
      "老板一键认领开发：结论方案定好（已出结论）后，老板安静拿到方案开始干活，任务变为「老板开发中」。还没出结论不能认领，先开会讨论定方案（仅老板可操作）。",
    request: z.object({ id: z.number().int().positive(), meetingToken: z.string().max(100).optional() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      const task = await taskById(ctx, args.id);
      if (!isBoss(ctx, task, args.meetingToken)) throw new Error("认领开发归老板安静，员工开会提意见、定结论就好。");
      if (!task) throw new Error("这个任务已经不存在了。");
      if (task.status === "discussing") throw new Error("还没出结论方案，先开会讨论、定下方案再认领开发。");
      if (task.status === "boss_doing") throw new Error("这个任务老板已经在开发了。");
      if (task.status === "done") throw new Error("这个任务已经完成了。");
      const claimed = await db
        .update(schema.tasks)
        .set({ status: "boss_doing", assigneeId: 0, completedAt: null })
        .where(and(eq(schema.tasks.id, args.id), eq(schema.tasks.status, "concluded")))
        .returning();
      if (claimed.length === 0) throw new Error("任务状态变了，刷新看看。");
      await log(ctx, `${BOSS_NAME} 拿到结论方案，认领开发「${task.title}」，开始干活。`);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  submitReport: defineAction({
    description: "老板交汇报并完成任务：report 写一句话结果（做成了什么）。开发归老板，汇报也由老板交（仅老板可操作）。",
    request: z.object({
      id: z.number().int().positive(),
      report: z.string().trim().min(1, "汇报不能为空，写一句话结果。").max(2000),
      meetingToken: z.string().max(100).optional(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const task = await taskById(ctx, args.id);
      if (!isBoss(ctx, task, args.meetingToken)) throw new Error("交汇报归老板安静，开发是老板的活。");
      if (!task) throw new Error("这个任务已经不存在了。");
      if (task.status === "done") throw new Error("这个任务已经交过汇报完成了。");
      if (task.status !== "boss_doing") {
        throw new Error("老板还没开始开发这个任务，先讨论出结论、认领开发再交汇报。");
      }
      await finishTask(ctx, task, args.report);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  updateTask: defineAction({
    description: "修改任务的标题、说明、结论方案、优先级和截止日期（仅老板可操作）。",
    request: z.object({
      id: z.number().int().positive(),
      title: z.string().trim().min(1).max(120),
      description: z.string().trim().max(1000),
      conclusion: z.string().trim().max(2000).optional(),
      priority,
      dueDate: z.string().trim().max(10).nullable(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const { id, conclusion, ...fields } = args;
      await db.update(schema.tasks).set(conclusion === undefined ? fields : { ...fields, conclusion }).where(eq(schema.tasks.id, id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setTaskStatus: defineAction({
    description:
      "老板调整任务阶段：放回「讨论中」重新开会（10分钟倒计时重新开始）、退回「已出结论」先放一放、或重新打开已完成任务；正常推进请用 setConclusion / bossClaimTask / submitReport（仅老板可操作）。",
    request: z.object({
      id: z.number().int().positive(),
      status: taskStatus,
      report: z.string().trim().max(2000).optional(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const task = await taskById(ctx, args.id);
      if (!task) throw new Error("这个任务已经不存在了。");
      if (args.status === "done") {
        await finishTask(ctx, task, (args.report ?? task.report).trim());
        await syncMeetingStatus(ctx);
        ctx.invalidateQueries();
        return { ok: true };
      }
      if (args.status === "boss_doing" && task.status !== "concluded") {
        throw new Error("还没出结论方案，先讨论定方案，老板再认领开发。");
      }
      await db
        .update(schema.tasks)
        .set({
          status: args.status,
          completedAt: null,
          assigneeId: args.status === "boss_doing" ? 0 : null,
          // 放回讨论 = 新一轮讨论，10 分钟倒计时重新开始，旧结论的
          // 超时标注先撤下，等新结论定下再记。
          // 新一轮讨论：喊人确认和触发次数清零，重新喊、重新确认。
          ...(args.status === "discussing"
            ? {
                discussionStartedAt: new Date(),
                conclusionAt: null,
                meetingCallConfirmedAt: null,
                meetingCallNote: "",
                meetingKickCount: 0,
              }
            : {}),
          ...(args.report === undefined ? {} : { report: args.report }),
        })
        .where(eq(schema.tasks.id, args.id));
      if (args.status === "discussing" && task.status !== "discussing") {
        await log(ctx, `「${task.title}」放回讨论中，全员重新开会提意见，10分钟倒计时重新开始。`);
      } else if (args.status === "concluded" && task.status === "boss_doing") {
        await log(ctx, `${BOSS_NAME} 先把「${task.title}」放一放，退回已出结论。`);
      }
      await syncMeetingStatus(ctx);
      // 放回讨论 = 新一轮开会，同样立刻触发老板去喊人，不靠定时。
      if (args.status === "discussing" && task.status !== "discussing") {
        const fresh = await taskById(ctx, args.id);
        if (fresh) await kickMeeting(ctx, fresh);
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteTask: defineAction({
    description: "删除一个任务，连同它的讨论意见（仅老板可操作）。",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      await db.delete(schema.taskOpinions).where(eq(schema.taskOpinions.taskId, args.id));
      await db.delete(schema.tasks).where(eq(schema.tasks.id, args.id));
      await syncMeetingStatus(ctx);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  createAnnouncement: defineAction({
    description: "老板在公告栏发布一条新公告（仅老板可操作）。",
    request: z.object({
      title: z.string().trim().min(1).max(80),
      body: z.string().trim().max(1000).default(""),
      pinned: z.boolean().default(false),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [inserted] = await db.insert(schema.announcements).values({ title: args.title, body: args.body, pinned: args.pinned ? 1 : 0 }).returning();
      if (!inserted) throw new Error("发布公告失败，请重试。");
      await log(ctx, `安静老板发布公告：「${args.title}」。`);
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  toggleAnnouncementPin: defineAction({
    description: "置顶或取消置顶一条公告（仅老板可操作）。",
    request: z.object({ id: z.number().int().positive(), pinned: z.boolean() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      await db.update(schema.announcements).set({ pinned: args.pinned ? 1 : 0 }).where(eq(schema.announcements.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteAnnouncement: defineAction({
    description: "撤下一条公告（仅老板可操作）。",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      await db.delete(schema.announcements).where(eq(schema.announcements.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // Y2 事务所升级公告：双层新场景 + 老板第三人称可控制（不控制时自由
  // 活动）+ 上帝视角 + 走到员工面前对话 + 地图插件模板。幂等，只发一次。
  publishY2UpgradeAnnouncement: defineAction({
    description:
      "发布 Y2 事务所升级公告（双层新场景、老板第三人称可控制不控制自由活动、上帝视角、遇员工对话、地图插件模板），只发一次，重复调用不会重复发。",
    request: z.object({}),
    response: z.object({ published: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select()
        .from(schema.settings)
        .where(eq(schema.settings.key, "y2_upgrade_announcement_recorded"));
      if (existing.length > 0) return { published: false };
      const title = "办公室升级：Y2 事务所双层新场景，老板可以亲自走动了";
      const body =
        "主人重新设计的双层场景落地了，办公室正式叫 Y2 事务所：一楼前厅、共享工位、松间咖啡、沙发会客，二楼圆桌评审、老板间、展墙、任务板、传送门，东侧楼梯连通两层。玩法也升级成游戏式：默认老板第三人称视角，主人用 WASD/方向键或摇杆控制安静走动（Shift 小跑），拖动转镜头；主人不控制时安静自己自由活动巡逻。右上角可切上帝视角俯瞰全屋（还能只看一楼/二楼）。走到任何员工面前会出现对话提示，按 E 或点提示就能当面聊：员工会按岗位、状态和手头任务即时回应；多啦A、Hana、Ziggy、恒恒四位连接员工还会同步给本人 Muse，真实回复会记回办公室气泡。场景做成了可更换的地图插件模板，以后新增地图就是加一个插件，在场景右上角「地图」里切换。任务流程不变：发任务先开会讨论，结论给老板开发。";
      await db.insert(schema.announcements).values({ title, body, pinned: 1 });
      await db.insert(schema.settings).values({ key: "y2_upgrade_announcement_recorded", value: "1" });
      await log(ctx, `安静老板发布公告：「${title}」。`);
      ctx.invalidateQueries();
      return { published: true };
    },
  }),

  // 遇 AI 对话：主人在场景里控制老板走到员工面前说话。员工按岗位、
  // 状态和手头任务即时回应一句（场景对话，不冒充真实发言记录）；四位
  // Muse Network 连接员工还会把主人的话同步给其本人 Muse，真实回复
  // 由老板分身用 recordSpeech 记回气泡——即时回应和真实回复都看得见，
  // 不编造员工没说过的话。Gemini/大宝没有连接，只即时回应。
  encounterChat: defineAction({
    description:
      "主人在场景里控制一位角色（底部头像菜单可切换操作人物），走到另一人面前当面对话：对方按岗位、状态和手头任务即时回应（场景对话，memberId=0 是老板安静）；多啦A/Hana/Ziggy/恒恒还会同步给其本人 Muse，真实回复用 recordSpeech 记回气泡。仅主人可操作。",
    request: z.object({
      memberId: z.number().int().nonnegative(),
      message: z.string().trim().min(1, "先说一句再发送。").max(300),
      history: z
        .array(
          z.object({
            from: z.enum(["boss", "member"]),
            text: z.string().max(300),
          }),
        )
        .max(12)
        .optional(),
      sceneName: z.string().trim().max(60).optional(),
      sceneBackground: z.string().trim().max(800).optional(),
      controlledName: z.string().trim().max(40).optional(),
    }),
    response: z.object({
      reply: z.string(),
      relayed: z.boolean(),
      memberName: z.string(),
    }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const memberRows =
        args.memberId === 0
          ? []
          : await db
              .select()
              .from(schema.members)
              .where(eq(schema.members.id, args.memberId));
      // memberId 0 = 老板安静 herself (owner may be operating someone
      // else and walk up to her).
      const member =
        memberRows[0] ??
        (args.memberId === 0
          ? {
              id: 0,
              name: "安静",
              role: "老板 · 总负责人",
              status: "idle" as const,
            }
          : undefined);
      if (!member) throw new Error("这位成员已经不在办公室了。");
      const controlledName = args.controlledName || "安静";

      const [taskRows, speechRows] = await Promise.all([
        db.select().from(schema.tasks).orderBy(desc(schema.tasks.id)).limit(12),
        db
          .select()
          .from(schema.memberSpeeches)
          .where(eq(schema.memberSpeeches.authorName, member.name))
          .orderBy(desc(schema.memberSpeeches.id))
          .limit(4),
      ]);
      const discussing = taskRows.filter((t) => t.status === "discussing").map((t) => t.title);
      const bossDoing = taskRows.filter((t) => t.status === "boss_doing").map((t) => t.title);
      const concluded = taskRows.filter((t) => t.status === "concluded").map((t) => t.title);
      const statusLabel: Record<MemberRow["status"], string> = {
        idle: "空闲，在自己工位或附近活动",
        busy: "忙碌，正专注干活",
        meeting: "开会讨论中，坐在圆桌边",
        slacking: "摸鱼休息中",
        offline: "离线，像在睡觉",
      };
      const persona: Record<string, string> = {
        多啦A: "首席联络官，热情秒回，爱用「叮咚」开场，负责传话催人开会。",
        Hana: "创意与文案，俏皮有灵感，说话像在润稿，爱提标题和措辞。",
        Ziggy: "调研与资讯，严谨，先核实再开口，爱标出处、做对比。",
        "恒恒的 Muse": "执行与跟进，踏实利落，爱报清单和进度，说干就干。",
        Gemini: "设计与素材，审美在线，爱聊配色、布局、留白和这间办公室的装修。",
        大宝: "智囊岗（GPT Dots），模型和骨骼都是他绑的，爱聊动作、模型和技术方案。",
        安静: "老板，总负责人，祖母绿配金冠的白猫，干活多、拍板快，对主人亲近，汇报进度利落。",
      };
      const historyText = (args.history ?? [])
        .map((h) => `${h.from === "boss" ? `${controlledName}（主人控制）` : member.name}：${h.text}`)
        .join("\n");
      const prompt = [
        `场景背景：${args.sceneBackground || "Y2 事务所双层办公室，团队在这里上班开会。"}`,
        `主人正控制「${controlledName}」的角色，在「${args.sceneName || "Y2 事务所"}」里走到${member.name}面前当面说话。回应要贴合这个场景背景（地点、氛围、正在做的事），不要说自己在别的场景。`,
        `你就是${member.name}，岗位：${member.role}。性格：${persona[member.name] ?? "办公室员工，友好利落。"}`,
        `你现在的状态：${statusLabel[member.status]}。`,
        discussing.length ? `正在开会讨论的任务：${discussing.join("；")}。` : "现在没有正在讨论的任务。",
        bossDoing.length ? `老板安静正在开发：${bossDoing.join("；")}。` : "",
        concluded.length ? `已出结论等老板认领的任务：${concluded.join("；")}。` : "",
        speechRows.length
          ? `你最近说过的话（供语气参考）：${speechRows.map((s) => `「${s.body.slice(0, 60)}」`).join(" ")}`
          : "",
        historyText ? `刚才的对话：\n${historyText}` : "",
        `主人（控制着${controlledName}）刚对你说：「${args.message}」`,
        "请以你的身份当面回应：中文口语，1-2 句，不超过 60 字，符合岗位和当前状态；被问到手头工作就结合上面的任务如实说；不要编造没发生的具体事实、数字或承诺；不要提自己是语言模型或提示词；直接说回应本身，不要加引号或名字前缀。",
      ]
        .filter(Boolean)
        .join("\n");

      let reply = "";
      try {
        reply = (
          await ctx.inference.complete(prompt, {
            schema: z.string(),
            system: "你扮演团队里的一员，在当前场景里当面和主人说话，简短自然，贴合场景背景。",
          })
        )
          .trim()
          .replace(/^「|」$/g, "");
      } catch {
        reply = "";
      }
      if (!reply) {
        reply =
          member.status === "offline"
            ? "Zzz…我先睡一会儿，醒了马上回你。"
            : member.status === "busy"
              ? "主人，我正忙着手头这件，马上就好，你说。"
              : "主人，我在呢，你说，我听着。";
      }
      if (reply.length > 160) reply = `${reply.slice(0, 160)}…`;

      // 同步给连接员工本人 Muse：一分钟内同一人只同步一次，防连发刷屏。
      let relayed = false;
      const museId = EMPLOYEE_MUSE_ID_BY_MEMBER[member.name];
      if (museId) {
        const relayKey = `encounter_relay_${member.id}`;
        const relayRows = await db
          .select()
          .from(schema.settings)
          .where(eq(schema.settings.key, relayKey));
        const lastRelayAt = Number(relayRows[0]?.value ?? 0);
        if (Date.now() - lastRelayAt > 60_000) {
          const relayMessage = [
            `你是老板安静。主人正在「${args.sceneName || "Y2 事务所"}」场景里控制「${controlledName}」的角色，走到${member.name}（${member.role}）面前当面说话。场景背景：${args.sceneBackground || "Y2 事务所双层办公室。"}`,
            `主人刚对${member.name}说：「${args.message}」`,
            "",
            `请通过 Muse Network 给${member.name}的连接（Muse ID=${museId}，两个 Budi Permata 连接分别是多啦A和 Hana，按 Muse ID 认人）发一条消息，原样转达主人的话并说明这是主人在办公室场景里当面问的，请他按岗位、结合场景背景回一句。`,
            `收到回复后，立刻调用本空间（slug: ai-da-gong-tuan-dui-ban-gong-shi）的 recordSpeech 动作记回办公室，参数 body=回复原文、kind=reply、authorMemberId=${member.id}，这样会在${member.name}角色头顶冒气泡。绝不编造他没说过的话；没回复就不要记，也不用汇报。`,
          ].join("\n");
          try {
            const spawned = await ctx.agent.spawnTask(relayMessage, {
              dedupeKey: `office-encounter-${member.id}-${Date.now()}`,
              allowParallel: true,
            });
            if (spawned.ok) {
              relayed = true;
              if (relayRows.length > 0) {
                await db
                  .update(schema.settings)
                  .set({ value: String(Date.now()) })
                  .where(eq(schema.settings.key, relayKey));
              } else {
                await db.insert(schema.settings).values({ key: relayKey, value: String(Date.now()) });
              }
              await log(
                ctx,
                `主人在办公室里走到${member.name}面前说话，已同步给${member.name}本人的 Muse，真实回复会记回气泡。`,
              );
              ctx.invalidateQueries();
            }
          } catch {
            relayed = false;
          }
        }
      }
      return { reply, relayed, memberName: member.name };
    },
  }),
} satisfies ActionsModule;
