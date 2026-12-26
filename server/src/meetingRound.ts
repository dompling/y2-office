import { dispatchDiagnostic } from "./dispatchPolicy";
import { z } from "@hatch/space-sdk";
import type { tasks, taskOpinions, memberSpeeches, settings } from "./schema";

type TaskRow = typeof tasks.$inferSelect;
type OpinionRow = typeof taskOpinions.$inferSelect;
type SettingRow = typeof settings.$inferSelect;
export const roundField = z.string().max(40).optional();
export const roundId = (task: TaskRow) => (task.discussionStartedAt ?? task.createdAt).toISOString();
export function requireRound(task: TaskRow, round: string | undefined) {
  if (round !== roundId(task)) throw new Error("会议轮次已变化或未提供本轮标识，请刷新任务卡。");
}

export const deliverySchema = z.object({
  memberId: z.number().int().positive(),
  status: z.enum(["accepted", "failed", "unavailable"]),
  reason: z.string().trim().max(300),
});
export const dispatchSchema = z.object({
  version: z.literal(1),
  round: z.string(),
  attempt: z.number().int().positive(),
  targets: z.array(z.object({
    memberId: z.number().int().positive(), name: z.string(),
    routable: z.boolean(), reason: z.string(),
  })),
  attemptTargets: z.array(z.number().int().positive()),
  // These are ONLY agent/owner reports, never a transport or employee receipt.
  reports: z.array(deliverySchema),
  reported: z.boolean(),
  note: z.string(),
});
export type Dispatch = z.infer<typeof dispatchSchema>;
export function readDispatch(task: TaskRow): Dispatch | null {
  try {
    const d = dispatchSchema.safeParse(JSON.parse(task.meetingCallNote));
    return d.success && d.data.round === roundId(task) && d.data.attempt === task.meetingKickCount ? d.data : null;
  } catch { return null; }
}
export function dispatchSummary(task: TaskRow, verified: ReadonlySet<number>) {
  const state = readDispatch(task);
  if (!state) return task.meetingCallNote ? "历史派发说明（未核验）" : "";
  if (!state.targets.length) return "本轮暂无成员。";
  const byId = new Map(state.reports.map(r => [r.memberId, r]));
  const lines = state.targets.map(t => {
    if (verified.has(t.memberId)) return t.name + "：本人已回执";
    const reported = byId.get(t.memberId);
    if (!t.routable) return t.name + "：不可用（" + t.reason + "）";
    if (reported?.status === "accepted") return t.name + "：代理自报派发接受（未核验实际收件）";
    if (reported) return t.name + "：派发" + (reported.status === "failed" ? "失败" : "不可用") + "（代理自报：" + dispatchDiagnostic(reported.reason) + "）";
    return t.name + "：等待派发报告/本人回执";
  });
  return lines.join("\n");
}
export const proofPrefix = "meeting_opinion_v1_";
export const replyPrefix = "meeting_reply_v1_";
export const speechPrefix = "meeting_speech_v1_";
export const proofSchema = z.object({
  taskId: z.number().int().positive(),
  opinionId: z.number().int().positive(),
  round: z.string(),
  source: z.enum(["owner", "transcribed", "verified"]),
  memberId: z.number().int().positive().nullable(),
});
type OpinionProof = z.infer<typeof proofSchema>;
export type ReplyProof = {taskId:number;round:string;memberId:number};
const replySchema = z.object({taskId:z.number().int().positive(),round:z.string(),memberId:z.number().int().positive()});
const speechProofSchema=z.object({speechId:z.number().int().positive(),taskId:z.number().int().positive().nullable(),round:z.string().nullable(),source:z.enum(["owner","transcribed","verified"])});
type SpeechProof=z.infer<typeof speechProofSchema>;
export const speechKey=(id:number)=>speechPrefix+id;
export const proofKey = (taskId:number,opinionId:number) => proofPrefix+taskId+"_"+opinionId;
export const replyKey = (taskId:number,round:string,memberId:number) => replyPrefix+taskId+"_"+round+"_"+memberId;

export function meetingEvidence(rows: SettingRow[]) {
  const opinions = new Map<number, OpinionProof>();
  const replies: ReplyProof[] = [];
  const speeches=new Map<number,SpeechProof>();
  for (const row of rows) {
    try {
      if (row.key.startsWith(proofPrefix)) {
        const parsed = proofSchema.safeParse(JSON.parse(row.value));
        if (parsed.success && row.key === proofKey(parsed.data.taskId,parsed.data.opinionId)) opinions.set(parsed.data.opinionId,parsed.data);
      } else if(row.key.startsWith(speechPrefix)){
        const parsed=speechProofSchema.safeParse(JSON.parse(row.value));
        if(parsed.success&&row.key===speechKey(parsed.data.speechId))speeches.set(parsed.data.speechId,parsed.data);
      } else if (row.key.startsWith(replyPrefix)) {
        const parsed = replySchema.safeParse(JSON.parse(row.value));
        if (parsed.success && row.key === replyKey(parsed.data.taskId,parsed.data.round,parsed.data.memberId)) replies.push(parsed.data);
      }
    } catch { /* Old or malformed state is not identity evidence. */ }
  }
  return { opinions, replies, speeches };
}
type Evidence = ReturnType<typeof meetingEvidence>;
export function opinionEvidence(task: TaskRow, opinion: OpinionRow, evidence: Evidence) {
  const proof = evidence.opinions.get(opinion.id);
  if (!proof || proof.taskId !== task.id) return {source:"legacy" as const,currentRound:false,verifiedIdentity:false,roundStartedAt:null};
  return {source:proof.source,currentRound:proof.round === roundId(task),verifiedIdentity:proof.source === "verified",roundStartedAt:proof.round};
}
export function speechEvidence(row:typeof memberSpeeches.$inferSelect,tasks:TaskRow[],evidence:Evidence){
  const proof=evidence.speeches.get(row.id);
  if(!proof)return {source:"legacy" as const,currentRound:false,taskId:null};
  const task=tasks.find(t=>t.id===proof.taskId);
  return {source:proof.source,currentRound:proof.taskId===null||Boolean(task&&roundId(task)===proof.round),taskId:proof.taskId};
}
export function currentReplies(task: TaskRow, evidence: Evidence) {
  return new Set(evidence.replies.filter(p=>p.taskId===task.id&&p.round===roundId(task)).map(p=>p.memberId));
}
export function allRoutedVerified(task:TaskRow, verified:ReadonlySet<number>) {
  const state=readDispatch(task);
  const targets=state?.targets.filter(t=>t.routable)??[];
  return targets.length>0 && targets.every(t=>verified.has(t.memberId));
}
