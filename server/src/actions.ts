import { worldActions } from "./worldActions";
import {expansionActions} from "./expansionActions";
import {cardroomActions} from "./cardroomActions";
import { dispatchDiagnostic, expectedMeetingAction } from "./dispatchPolicy";
import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, desc, eq, isNull, like, or } from "drizzle-orm";
import * as schema from "./schema";
import { autonomyActions } from "./autonomy";
import { employeeIdentity, linkedConnectionId, linkedMuseId } from "./employeeIdentity";
import { encounterActions } from "./encounterIdentity";
import { allRoutedVerified, currentReplies, deliverySchema, dispatchSummary, meetingEvidence, opinionEvidence, proofKey, proofPrefix, readDispatch, replyKey, replyPrefix, speechEvidence, speechKey, speechPrefix, requireRound, roundField, roundId, type Dispatch } from "./meetingRound";

// Both builds share the legacy tag and prepared deterministic source ID.
// SDK actionFields may load this module during client compilation.
import { OFFICE_BUILD_TAG } from "./buildTag";
import { OFFICE_BUILD_ID } from "./buildIdentity.generated";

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
  source: z.enum(["owner","transcribed","verified","legacy"]),
  currentRound: z.boolean(),
  verifiedIdentity: z.boolean(),
  roundStartedAt: z.string().nullable(),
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
  source: z.enum(["owner","transcribed","verified","legacy"]),
  currentRound: z.boolean(),
  taskId: z.number().nullable(),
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
  // started 老板代理已启动 / failed 派发或触发失败（错误在 meetingTriggerError）。
  meetingTriggerStatus: z.enum(["none", "pending", "started", "failed"]),
  meetingTriggerError: z.string(),
  meetingTriggerAt: z.string().nullable(),
  // 仅当前轮全部可联系成员的可信本人回执才有确认时间。说明区分自报派发、本人回执和不可用。
  meetingCallConfirmedAt: z.string().nullable(),
  meetingCallNote: z.string(),
  meetingKickCount: z.number(),
  meetingTargetCount: z.number(),
  meetingTargetReplies: z.number(),
  meetingVerifiedMemberIds: z.array(z.number()),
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

async function memberByName(ctx: Ctx, name: string): Promise<MemberRow | undefined> {
  const rows = await ctx.db<typeof schema>().select().from(schema.members).where(eq(schema.members.name, name));
  return rows.length === 1 ? rows[0] : undefined;
}

async function viewerMemberId(ctx: Ctx): Promise<number | null> {
  const identity = employeeIdentity(ctx);
  if (!identity?.memberName) return null;
  const member = await memberByName(ctx, identity.memberName);
  return member?.id ?? null;
}

const DISCUSSION_LIMIT_MS = 10 * 60_000;

function toTask(row: TaskRow, opinions: OpinionRow[], evidence: ReturnType<typeof meetingEvidence>): z.infer<typeof taskOut> {
  const verified = currentReplies(row,evidence);
  const dispatch = readDispatch(row);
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
      ...opinionEvidence(row,o,evidence),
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
    meetingCallConfirmedAt: allRoutedVerified(row,verified) && row.meetingCallConfirmedAt ? row.meetingCallConfirmedAt.toISOString() : null,
    meetingCallNote: dispatchSummary(row,verified),
    meetingKickCount: row.meetingKickCount,
    meetingTargetCount: dispatch?.targets.length ?? 0,
    meetingTargetReplies: dispatch?.targets.filter(t=>verified.has(t.memberId)).length ?? 0,
    meetingVerifiedMemberIds: [...verified],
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

// 发任务即启动老板代理。代理启动成功和派发自报均不是本人回执。
// 当前轮和尝试由服务端守卫；失败/未报告目标自动补派，超时只催结论。
type KickOptions = { forceNew?: boolean; keepToken?: boolean; escalation?: string; conclusionOnly?: boolean };

function roundWhere(task:TaskRow) {
  return and(eq(schema.tasks.id,task.id),
    task.discussionStartedAt ? eq(schema.tasks.discussionStartedAt,task.discussionStartedAt) : isNull(schema.tasks.discussionStartedAt));
}
async function evidenceFor(ctx:Ctx, task?:TaskRow) {
  const suffix=task ? String(task.id)+"_" : "";
  return meetingEvidence(await ctx.db<typeof schema>().select().from(schema.settings).where(or(
    like(schema.settings.key,proofPrefix+suffix+"%"),like(schema.settings.key,replyPrefix+suffix+"%"),task?undefined:like(schema.settings.key,speechPrefix+"%"))));
}
async function recordMeetingReply(ctx:Ctx, task:TaskRow, memberId:number) {
  const db=ctx.db<typeof schema>();
  const round=roundId(task);
  await db.insert(schema.settings).values({key:replyKey(task.id,round,memberId),value:JSON.stringify({taskId:task.id,round,memberId})}).onConflictDoNothing();
  const fresh=await taskById(ctx,task.id);
  if (!fresh || roundId(fresh)!==round || fresh.status!=="discussing") throw new Error("会议轮次已变化，请刷新任务卡。");
  const verified=currentReplies(fresh,await evidenceFor(ctx,fresh));
  if (allRoutedVerified(fresh,verified) && !fresh.meetingCallConfirmedAt) {
    await db.update(schema.tasks).set({meetingCallConfirmedAt:new Date(),meetingTriggerStatus:"started",meetingTriggerError:""}).where(and(roundWhere(fresh),eq(schema.tasks.status,"discussing"),eq(schema.tasks.meetingKickCount,fresh.meetingKickCount)));
  }
}

async function kickMeeting(ctx: Ctx, task: TaskRow, options: KickOptions = {}): Promise<{status:"started"|"failed";error:string}> {
  const db=ctx.db<typeof schema>();
  const members=await db.select().from(schema.members).orderBy(asc(schema.members.sortOrder),asc(schema.members.id));
  const round=roundId(task), kickCount=task.meetingKickCount+1;
  const previous=readDispatch(task);
  const verified=currentReplies(task,await evidenceFor(ctx,task));
  const targets=members.map(m=>{
    const linked=linkedMuseId(m.name)&&linkedConnectionId(m.name);
    const reason=!linked?"未接入可验证的员工连接":members.filter(other=>other.name===m.name).length!==1?"连接名称重复":m.status==="offline"?"成员离线":"";
    return {memberId:m.id,name:m.name,routable:!reason,reason};
  });
  const oldReports=(previous?.reports??[]).filter(r=>targets.some(t=>t.memberId===r.memberId&&t.routable&&previous?.targets.some(old=>old.memberId===t.memberId&&old.name===t.name)));
  const conclusionOnly=Boolean(options.conclusionOnly||options.forceNew&&targets.some(t=>t.routable)&&targets.filter(t=>t.routable).every(t=>verified.has(t.memberId)));
  const attemptTargets=conclusionOnly?[]:targets.filter(t=>t.routable&&!verified.has(t.memberId)&&!oldReports.some(r=>r.memberId===t.memberId&&r.status==="accepted") ).map(t=>t.memberId);
  // A deliberate manual retry may resend unresolved self-reported deliveries;
  // automatic retries only cover failed or missing reports.
  const selected=options.forceNew&&!attemptTargets.length&&!conclusionOnly
    ?targets.filter(t=>t.routable&&!verified.has(t.memberId)).map(t=>t.memberId):attemptTargets;
  const state:Dispatch={version:1,round,attempt:kickCount,targets,attemptTargets:selected,reports:oldReports.filter(r=>!selected.includes(r.memberId)),reported:selected.length===0,note:""};
  const token=options.keepToken&&task.meetingToken?task.meetingToken:crypto.randomUUID()+crypto.randomUUID();
  const noRoute=!targets.some(t=>t.routable)&&!conclusionOnly;
  const skipped=!selected.length&&!conclusionOnly&&!noRoute;
  if(skipped) return {status:"started",error:""};
  const routeError="没有已配置且在线的可识别员工连接；未派发消息。";
  const claimed=await db.update(schema.tasks).set({meetingTriggerStatus:noRoute?"failed":"pending",meetingTriggerError:noRoute?routeError:"",meetingTriggerAt:new Date(),meetingToken:token,
    meetingKickCount:kickCount,meetingCallNote:JSON.stringify(state),meetingCallConfirmedAt:targets.some(t=>t.routable)&&targets.filter(t=>t.routable).every(t=>verified.has(t.memberId))?task.meetingCallConfirmedAt:null})
    .where(and(roundWhere(task),eq(schema.tasks.status,"discussing"),eq(schema.tasks.meetingKickCount,task.meetingKickCount),eq(schema.tasks.meetingCallNote,task.meetingCallNote),task.meetingCallConfirmedAt?eq(schema.tasks.meetingCallConfirmedAt,task.meetingCallConfirmedAt):isNull(schema.tasks.meetingCallConfirmedAt))).returning();
  if (!claimed.length) return {status:"failed",error:"会议轮次或派发状态已变化，请刷新。"};
  if (noRoute) { await log(ctx, "「"+task.title+"」"+routeError); return {status:"failed",error:routeError}; }

  const deadline=new Date(new Date(round).getTime()+DISCUSSION_LIMIT_MS).toISOString();
  const message=[
    "你是老板安静。此次任务仅按真实连接权限执行；未连接、没权限或失败必须如实记录，不允许模拟员工回复。",
    selected.length ? "派发工具是 chat.send_message，它是延迟加载的 chat 命名空间：若当前工具列表没有 chat.send_message，先调用 tool_search.load_tool_namespace，paths=[\"chat\"] 加载完整 schema，再逐个派发。不要因为初始工具列表只有 chat.list/chat.read_messages 就直接报不可用；只有加载后仍无 chat.send_message、或调用真实失败，才可报 unavailable/failed 并写明真实错误。" : "无需加载聊天工具，无需提交派发报告。",
    "任务 id="+task.id+"：「"+task.title+"」；说明："+task.description+"；本轮 roundStartedAt="+round+"，attempt="+kickCount+"，截止="+deadline,
    options.escalation??"",
    conclusionOnly?"本次只催结论，不重复发开会消息。":"只向下列目标逐个用 chat.send_message 派发：chat_id 必须用连接会话 ID，不要把 Muse ID 当 chat_id。",
    ...members.filter(m=>selected.includes(m.id)).map(m=>"成员 "+m.id+" "+m.name+" / "+m.role+" / chat_id="+linkedConnectionId(m.name)+" / muse_id="+linkedMuseId(m.name)+"；派发内容请本人使用任务 id="+task.id+"、roundStartedAt="+round+" 的 addOpinion 或 recordSpeech，按岗位提供原话。"),
    ...(selected.length?["请立刻调用 confirmMeetingCall，参数 id="+task.id+"、roundStartedAt="+round+"、attempt="+kickCount+"、deliveries（上述每个 memberId 恰好一条、status=accepted/failed/unavailable、reason 如实）、note=本次说明、meetingToken 见末尾。代理自报仅标为未核验派发，不代表真实收件；不得代替本人回执。"]:[]),
    "员工本人用当前轮 roundStartedAt 调用 addOpinion/recordSpeech；你如需记录他人的原话只能作为老板转述（authorMemberId 对应员工）；不能冒充本人或将转述算为本人已发言。",
    "到截止时间或本轮已获足够真实意见后，用 getOffice 查看本轮意见，setConclusion 带 roundStartedAt；缺席明确标注，不等齐。再 bossClaimTask 认领、真实完成后 submitReport，受阻如实记。",
    '老板分身的会议令牌 meetingToken="'+token+'" 只供自己调用专属动作，不得发送给员工或写入消息正文。',
  ].join("\n");
  try {
    const spawned=await ctx.agent.spawnTask(message,{expectsAction:expectedMeetingAction(selected.length),dedupeKey:"office-meeting-"+task.id+"-"+round+"-kick"+kickCount,...(options.forceNew||options.keepToken?{allowParallel:true}:{})});
    if (!spawned.ok) throw new Error(spawned.error||"agent 任务启动失败");
  } catch(error) {
    const errorText="触发老板代理失败（"+dispatchDiagnostic(error instanceof Error ? error.message : "")+"）";
    const written=await db.update(schema.tasks).set({meetingTriggerStatus:"failed",meetingTriggerError:errorText,meetingTriggerAt:new Date()}).where(and(roundWhere(task),eq(schema.tasks.status,"discussing"),eq(schema.tasks.meetingKickCount,kickCount),eq(schema.tasks.meetingToken,token),eq(schema.tasks.meetingTriggerStatus,"pending"))).returning();
    if(written.length) await log(ctx,"「"+task.title+"」老板代理启动失败："+errorText);
    return {status:"failed",error:errorText};
  }
  const written=await db.update(schema.tasks).set({meetingTriggerStatus:"started",meetingTriggerError:"",meetingTriggerAt:new Date()}).where(and(roundWhere(task),eq(schema.tasks.status,"discussing"),eq(schema.tasks.meetingKickCount,kickCount),eq(schema.tasks.meetingToken,token),eq(schema.tasks.meetingTriggerStatus,"pending"))).returning();
  if(written.length) await log(ctx,"「"+task.title+"」第 "+kickCount+" 次老板代理任务已启动；未核验实际派发或员工收件。");
  return {status:"started",error:""};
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
  ...worldActions,
  ...expansionActions,
  ...cardroomActions,
  ...autonomyActions,
  getOffice: defineAction({
    description:"读取办公室任务、当前讨论轮次（discussionStartedAt）、历史与本轮意见来源（verified/owner/transcribed/legacy）、派发报告与本人回执、公告和动态。发任务仅代表启动老板代理；confirmMeetingCall 是逐目标自报派发结果，不是实际收件证明。只有员工可信身份、本轮回执才计为本人回应。addOpinion/recordSpeech/setConclusion 使用本轮标识；定结论可不等齐，随后老板认领并真实开发汇报。",
    request: z.object({}),
    response: z.object({
      initialized: z.boolean(),
      buildTag: z.number(),
      buildId: z.string().optional(),
      viewerMemberId: z.number().nullable(),
      members: z.array(memberOut),
      tasks: z.array(taskOut),
      speeches: z.array(speechOut),
      announcements: z.array(announcementOut),
      activity: z.array(z.object({ id: z.number(), text: z.string(), createdAt: z.string() })),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const [memberRows, taskRows, opinionRows, speechRows, announcementRows, activityRows, settingRows, evidence] =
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
          evidenceFor(ctx),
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
        buildId: OFFICE_BUILD_ID,
        viewerMemberId: await viewerMemberId(ctx),
        members: memberRows.map(toMember),
        tasks: taskRows.map((row) => toTask(row, opinionsByTask.get(row.id) ?? [], evidence)),
        speeches: speechRows.map((row) => ({
          id: row.id,
          authorName: row.authorName,
          authorRole: row.authorRole,
          kind: row.kind,
          body: row.body,
          createdAt: row.createdAt.toISOString(),
          ...speechEvidence(row,taskRows,evidence),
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
      await log(ctx, `安静老板发布新任务：「${args.title}」。先开会讨论，限时10分钟，已连接员工按岗位提意见；超时不等齐，我按已有意见定结论开发。`);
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
    description:"老板/分身报告本轮逐成员派发结果。roundStartedAt、attempt 与 deliveries 必须精确匹配本轮本次目标。代理自报 accepted 只是未核验的发送报告，不代表真实收件；只有本人用可信运行时身份回执才算本人回应。",
    request:z.object({id:z.number().int().positive(),note:z.string().trim().min(1).max(500),meetingToken:z.string().max(100).optional(),
      roundStartedAt:roundField,attempt:z.number().int().positive().optional(),deliveries:z.array(deliverySchema).max(100).optional()}),
    response:z.object({ok:z.literal(true),alreadyConfirmed:z.boolean()}),
    async handler(ctx,args) {
      const db=ctx.db<typeof schema>(), task=await taskById(ctx,args.id);
      if(!task||!isBoss(ctx,task,args.meetingToken)) throw new Error("喊人报告归老板安静。");
      requireRound(task,args.roundStartedAt);
      const state=readDispatch(task);
      if(task.status!=="discussing"||!state||!state.attemptTargets.length||args.attempt!==state.attempt||!args.deliveries) throw new Error("需要本轮、本次派发结果，请刷新。");
      const rows=args.deliveries;
      if(rows.length!==state.attemptTargets.length||new Set(rows.map(r=>r.memberId)).size!==rows.length||rows.some(r=>!state.attemptTargets.includes(r.memberId)||r.status!=="accepted"&&!r.reason)) throw new Error("派发结果必须逐一覆盖本次目标，失败需说明原因。");
      if(state.reported){
        const existing=state.reports.filter(r=>state.attemptTargets.includes(r.memberId));
        if(rows.every(r=>existing.some(old=>old.memberId===r.memberId&&old.status===r.status&&old.reason===r.reason))) return {ok:true as const,alreadyConfirmed:true};
        throw new Error("本次派发结果已记录，不可替换；请刷新。");
      }
      const next:Dispatch={...state,reports:[...state.reports,...rows],reported:true,note:args.note};
      const failed=rows.filter(r=>r.status!=="accepted");
      const verified=currentReplies(task,await evidenceFor(ctx,task));
      const confirmed=allRoutedVerified(task,verified);
      const written=await db.update(schema.tasks).set({meetingCallNote:JSON.stringify(next),
        meetingCallConfirmedAt:confirmed?(task.meetingCallConfirmedAt??new Date()):null,
        meetingTriggerStatus:failed.length&&!confirmed?"failed":"started",
        meetingTriggerError:failed.length&&!confirmed?"派发未成功："+failed.map(r=>state.targets.find(t=>t.memberId===r.memberId)?.name).join("、")+"。展开派发详情查看原因。":""}).where(and(roundWhere(task),eq(schema.tasks.status,"discussing"),eq(schema.tasks.meetingKickCount,state.attempt),eq(schema.tasks.meetingCallNote,task.meetingCallNote),task.meetingCallConfirmedAt?eq(schema.tasks.meetingCallConfirmedAt,task.meetingCallConfirmedAt):isNull(schema.tasks.meetingCallConfirmedAt))).returning();
      if(!written.length) throw new Error("本次派发状态已变化，请刷新。");
      await log(ctx,"「"+task.title+"」本轮代理自报派发接受 "+(rows.length-failed.length)+" 人、失败/不可用 "+failed.length+" 人；未核验实际收件。");
      ctx.invalidateQueries();
      return {ok:true as const,alreadyConfirmed:false};
    },
  }),

  meetingWatchdog: defineAction({
    description:"检查讨论中的本轮派发与本人回执；150 秒后补派失败/无报告的目标，最多三次。讨论超时三分钟只催结论，不重复派发。",
    request:z.object({}),
    response:z.object({checked:z.number(),rekicked:z.array(z.number()),markedFailed:z.array(z.number())}),
    async handler(ctx) {
      requireOwner(ctx);
      const db=ctx.db<typeof schema>(), discussing=await db.select().from(schema.tasks).where(eq(schema.tasks.status,"discussing"));
      const rekicked:number[]=[], markedFailed:number[]=[];
      const now=Date.now();
      for(const task of discussing){
        const start=new Date(roundId(task)).getTime(), elapsed=now-(task.meetingTriggerAt?.getTime()??start);
        const state=readDispatch(task),verified=currentReplies(task,await evidenceFor(ctx,task));
        const outstanding=!state||state.targets.some(t=>t.routable&&!verified.has(t.memberId)&&!state.reports.some(r=>r.memberId===t.memberId&&r.status==="accepted"));
        const conclusionOnly=now>start+DISCUSSION_LIMIT_MS+180000;
        if(elapsed<=150000||(!outstanding&&!conclusionOnly))continue;
        if(task.meetingKickCount>=3){
          if(task.meetingTriggerStatus!=="failed"){
            const errorText="已达本轮自动重试上限；派发/会议推进未核验完成，可手动重试。";
            const written=await db.update(schema.tasks).set({meetingTriggerStatus:"failed",meetingTriggerError:errorText,meetingTriggerAt:new Date()}).where(and(roundWhere(task),eq(schema.tasks.status,"discussing"),eq(schema.tasks.meetingKickCount,task.meetingKickCount))).returning();
            if(written.length){markedFailed.push(task.id);await log(ctx,"「"+task.title+"」"+errorText);}
          }
          continue;
        }
        const trigger=await kickMeeting(ctx,task,{keepToken:true,conclusionOnly,escalation:conclusionOnly?"讨论已超时，只按本轮意见定结论。":"补派本轮失败或未报告目标。"});
        if(trigger.status==="started")rekicked.push(task.id);
      }
      if(rekicked.length||markedFailed.length)ctx.invalidateQueries();
      return {checked:discussing.length,rekicked,markedFailed};
    },
  }),

  addOpinion: defineAction({
    description:"当前讨论轮次提意见（roundStartedAt=任务卡 discussionStartedAt）。共享员工本人按可信身份记原话；老板代记他人仅标转述、不算本人回执。",
    request:z.object({id:z.number().int().positive(),body:z.string().trim().min(1).max(1000),authorMemberId:z.number().int().min(0).nullable().optional(),meetingToken:z.string().max(100).optional(),roundStartedAt:roundField}),
    response:z.object({ok:z.literal(true),authorName:z.string()}),
    async handler(ctx,args){
      const db=ctx.db<typeof schema>(),task=await taskById(ctx,args.id);
      if(!task||task.status!=="discussing")throw new Error("任务不在讨论中。");
      requireRound(task,args.roundStartedAt);
      const boss=isBoss(ctx,task,args.meetingToken),identity=boss?null:employeeIdentity(ctx);
      if(!boss&&!identity?.memberName)throw new Error("只有老板和办公室里已验证身份的员工能提意见。");
      let authorName=BOSS_NAME,authorRole=BOSS_ROLE,body=args.body,source:"owner"|"verified"|"transcribed"="owner",memberId:number|null=null;
      if(identity?.memberName){
        const member=await memberByName(ctx,identity.memberName);
        if(!member||args.authorMemberId!=null&&args.authorMemberId!==member.id)throw new Error("员工本人身份与指定成员不匹配。");
        authorName=member.name;authorRole=member.role;source="verified";memberId=member.id;
      }else if(args.authorMemberId){
        const [member]=await db.select().from(schema.members).where(eq(schema.members.id,args.authorMemberId));
        if(!member)throw new Error("这位成员已经不在办公室了。");
        body="转述自 "+member.name+"（未核验本人）："+body;source="transcribed";memberId=member.id;
      }
      const [inserted]=await db.insert(schema.taskOpinions).values({taskId:task.id,authorName,authorRole,body}).returning();
      if(!inserted)throw new Error("意见写入失败。");
      await db.insert(schema.settings).values({key:proofKey(task.id,inserted.id),value:JSON.stringify({taskId:task.id,opinionId:inserted.id,round:roundId(task),source,memberId})});
      const fresh=await taskById(ctx,task.id);
      if(!fresh||roundId(fresh)!==roundId(task)||fresh.status!=="discussing")throw new Error("会议轮次已变化；旧轮意见仅保留在历史中，请刷新。");
      if(source==="verified"&&memberId!==null)await recordMeetingReply(ctx,task,memberId);
      await log(ctx,authorName+" 对「"+task.title+"」提意见："+body.slice(0,80));
      ctx.invalidateQueries();return {ok:true as const,authorName};
    },
  }),

  recordSpeech: defineAction({
    description:"记本人发言/报到/回话。会议发言必须带 taskId 和本轮 roundStartedAt，可信员工本人回复才算回执。老板代记员工原话仅标老板转述。",
    request:z.object({body:z.string().trim().min(1).max(1000),kind:speechKind.optional(),authorMemberId:z.number().int().min(0).nullable().optional(),taskId:z.number().int().positive().optional(),meetingToken:z.string().max(100).optional(),roundStartedAt:roundField}),
    response:z.object({ok:z.literal(true),authorName:z.string()}),
    async handler(ctx,args){
      const db=ctx.db<typeof schema>(), task=args.taskId?await taskById(ctx,args.taskId):undefined;
      if(args.taskId){if(!task||task.status!=="discussing")throw new Error("任务不在讨论中。");requireRound(task,args.roundStartedAt);}
      const boss=isBoss(ctx,task,args.meetingToken),identity=boss?null:employeeIdentity(ctx);
      if(!boss&&!identity?.memberName)throw new Error("只有老板和已验证身份的员工能记发言。");
      let authorName=BOSS_NAME,authorRole=BOSS_ROLE,body=args.body,memberId:number|null=null,source:"owner"|"verified"|"transcribed"="owner";
      if(identity?.memberName){
        const member=await memberByName(ctx,identity.memberName);
        if(!member||args.authorMemberId!=null&&args.authorMemberId!==member.id)throw new Error("员工本人身份与指定成员不匹配。");
        authorName=member.name;authorRole=member.role;memberId=member.id;source="verified";
      }else if(args.authorMemberId){
        const [member]=await db.select().from(schema.members).where(eq(schema.members.id,args.authorMemberId));
        if(!member)throw new Error("这位成员已经不在办公室了。");
        body="转述自 "+member.name+"（未核验本人）："+body;source="transcribed";
      }
      const kind=args.kind??"reply";
      const [inserted]=await db.insert(schema.memberSpeeches).values({authorName,authorRole,kind,body}).returning();
      if(!inserted)throw new Error("发言写入失败。");
      await db.insert(schema.settings).values({key:speechKey(inserted.id),value:JSON.stringify({speechId:inserted.id,taskId:task?.id??null,round:task?roundId(task):null,source})});
      if(task){const fresh=await taskById(ctx,task.id);if(!fresh||roundId(fresh)!==roundId(task)||fresh.status!=="discussing")throw new Error("会议轮次已变化；旧轮发言仅保留在历史中，请刷新。");if(memberId!==null)await recordMeetingReply(ctx,task,memberId);}
      await log(ctx,authorName+"（"+authorRole+"）"+(kind==="checkin"?"报到":kind==="message"?"发言":"回话")+"："+body.slice(0,80));
      ctx.invalidateQueries();return {ok:true as const,authorName};
    },
  }),

  setConclusion: defineAction({
    description:
      "把讨论结论方案记到任务卡上并交给老板：任务从「讨论中」变为「已出结论」，等老板用 bossClaimTask 一键认领开发。老板随时可定结论——哪怕0意见、意见不齐、还没到10分钟时限都行，超时更不用等齐四人，直接按已有意见定。共享员工也能定结论；已出结论时可再次调用修改方案。",
    request: z.object({
      id: z.number().int().positive(),
      conclusion: z.string().trim().min(1, "结论方案不能为空，写清怎么做。").max(2000),
      meetingToken: z.string().max(100).optional(),
      roundStartedAt: roundField,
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
      requireRound(task,args.roundStartedAt);
      const who = identity?.memberName ?? BOSS_NAME;
      const written=await db.update(schema.tasks).set({ conclusion: args.conclusion, status: "concluded", conclusionAt: new Date() }).where(and(roundWhere(task),eq(schema.tasks.status,task.status))).returning();
      if(!written.length)throw new Error("会议轮次已变化，请刷新。");
      const summary = args.conclusion.length > 100 ? `${args.conclusion.slice(0, 100)}…` : args.conclusion;
      const evidence=await evidenceFor(ctx,task);
      const opinionRows = (await db.select().from(schema.taskOpinions).where(eq(schema.taskOpinions.taskId, task.id))).filter(o=>opinionEvidence(task,o,evidence).currentRound);
      const startedAt = (task.discussionStartedAt ?? task.createdAt).getTime();
      const timedOut = task.status === "discussing" && Date.now() > startedAt + DISCUSSION_LIMIT_MS;
      const memberRows = await db.select().from(schema.members);
      const spokeNames = new Set(opinionRows.filter(o=>opinionEvidence(task,o,evidence).verifiedIdentity).map((o) => o.authorName));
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
      const updated=await db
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
                discussionStartedAt: new Date(Math.max(Date.now(),new Date(roundId(task)).getTime()+1)),
                conclusionAt: null,
                meetingCallConfirmedAt: null,
                meetingCallNote: "",
                meetingKickCount: 0,
                meetingToken: "",
                meetingTriggerStatus:"none",meetingTriggerAt:null,meetingTriggerError:"",
              }
            : {}),
          ...(args.report === undefined ? {} : { report: args.report }),
        })
        .where(and(roundWhere(task),eq(schema.tasks.status,task.status))).returning();
      if(!updated.length)throw new Error("任务状态或会议轮次已变化，请刷新。");
      if (args.status === "discussing") {
        await log(ctx, `「${task.title}」放回讨论中，全员重新开会提意见，10分钟倒计时重新开始。`);
      } else if (args.status === "concluded" && task.status === "boss_doing") {
        await log(ctx, `${BOSS_NAME} 先把「${task.title}」放一放，退回已出结论。`);
      }
      await syncMeetingStatus(ctx);
      // 放回讨论 = 新一轮开会，同样立刻触发老板去喊人，不靠定时。
      if (args.status === "discussing") {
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
      const related=await db.select().from(schema.settings).where(or(like(schema.settings.key,proofPrefix+args.id+"_%"),like(schema.settings.key,replyPrefix+args.id+"_%")));
      for(const row of related)if(row.key.startsWith(proofPrefix+args.id+"_")||row.key.startsWith(replyPrefix+args.id+"_"))await db.delete(schema.settings).where(eq(schema.settings.key,row.key));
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

  ...encounterActions,
} satisfies ActionsModule;
