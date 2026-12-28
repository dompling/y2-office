import {useLiveExpansion} from "./world/runtime/useLiveExpansion";
import {showStartup,finishStartup} from "./startupStatus";
import { NoticeCard } from "./ui/NoticeCard";
import { enqueueNotice,dismissNotice,type Notice } from "./ui/noticeQueue";
import { useOfficeTheme } from "./ui/officeTheme";
import { LiveFeed } from "./ui/LiveFeedCard";
import { buildLiveFeed, resolveLiveFeedEnabled } from "./ui/liveFeed";
import { AutonomyPanel, useAutonomy } from "./AutonomyPanel";
import {
  useEffect,
  useRef,
  useCallback,
  useMemo,
  useState,
  type ComponentType,
  type FormEvent,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { OneScreen, SafeAreaTopScrim, useSpaceViewer } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { awaitVerifiedEncounter, type EncounterInput } from "./encounterClient";
// The 3D scene (three.js + the Mint models) loads on its own after the
// office data, so the task board and drawers are usable immediately
// instead of waiting on the heaviest part of the page. Type-only here;
// the component itself is dynamically imported in App below.
import type { HotspotId, OfficeSceneProps, SceneSpeech } from "./OfficeScene";
import {currentTaskBoardRows} from "./engine/taskBoardData";
import { MusicDrawer, useMusicPlayer } from "./MusicPlayer";
import { BOSS_AVATAR, avatarForMember, onAvatarError } from "./avatars";

const FIELDS = actionFields<typeof Actions>();

// Protocol freshness remains monotonic for older cached clients; the
// deterministic content ID was prepared before either bundle is built.
import { OFFICE_BUILD_TAG } from "../../server/src/buildTag";
import { OFFICE_BUILD_ID } from "../../server/src/buildIdentity.generated";

// Fetch the current office past the browser cache. A plain
// location.reload() in the webview happily re-serves the cached
// old page, so the "new version" banner just came back and the
// button looked dead (owner reported exactly that). Instead:
// revalidate the document into the cache, then navigate to the
// same address with a one-off query so the document itself is
// fetched fresh and pulls the new hashed bundles.
async function refreshToNewVersion() {
  try {
    await fetch(window.location.href, { cache: "reload" });
  } catch {
    // Offline or blocked: the navigation below still tries.
  }
  try {
    const url = new URL(window.location.href);
    if (!/^https?:$/.test(url.protocol)) throw new Error("non-http document");
    url.searchParams.set("fresh", String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}

type Office = ApiResponse<typeof api, "getOffice">;
type Member = Office["members"][number];
type Task = Office["tasks"][number];
type MemberStatus = Member["status"];
type TaskStatus = Task["status"];
type Priority = Task["priority"];

const STATUS_LABEL: Record<MemberStatus, string> = {
  idle: "空闲待命",
  busy: "忙碌干活",
  meeting: "开会中",
  slacking: "摸鱼中",
  offline: "离线",
};

const STATUS_DOT: Record<MemberStatus, string> = {
  idle: "#2fbf8f",
  busy: "#ff6b4a",
  meeting: "#3b82f6",
  slacking: "#ffc53d",
  offline: "#9ca3af",
};

const PRIORITY_LABEL: Record<Priority, string> = {
  low: "不急",
  normal: "普通",
  high: "重要",
  urgent: "十万火急",
};

const PRIORITY_COLOR: Record<Priority, string> = {
  low: "#9db8b1",
  normal: "#3b82f6",
  high: "#f59e0b",
  urgent: "#ef4444",
};

const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  discussing: "讨论中",
  concluded: "已出结论",
  boss_doing: "老板开发中",
  done: "已完成",
};

const TASK_STATUS_COLOR: Record<TaskStatus, string> = {
  discussing: "#3b82f6",
  concluded: "#d97706",
  boss_doing: "#ff6b4a",
  done: "#2fbf8f",
};

const PALETTE = ["#2563eb", "#db2777", "#d97706", "#0f766e", "#7c3aed", "#dc2626", "#0891b2", "#65a30d"];

function formatTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

// Wall-clock time the office data last landed, shown on the task board
// so a stale page is obvious at a glance instead of looking current.
function formatClock(ms: number): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

// Workflow: 新任务先开会讨论，员工按岗位提意见，结论方案交给老板，
// 老板一键认领开发。任务不分给具体员工。讨论限时 10 分钟：超时没
// 意见/意见不齐，老板直接按已有意见定结论开发，不等齐四个人；老板
// 随时可定结论（哪怕 0 意见）。
const DISCUSSION_LIMIT_MS = 10 * 60_000;

interface DiscussionInfo {
  /** ms left before the 10-minute limit; negative once timed out. */
  remainingMs: number;
  expired: boolean;
  /** 0..1 of the 10 minutes still left, for the countdown bar. */
  fractionLeft: number;
  label: string;
}

function discussionInfo(task: Task, nowMs: number): DiscussionInfo {
  const deadline = task.discussionDeadlineAt
    ? new Date(task.discussionDeadlineAt).getTime()
    : new Date(task.createdAt).getTime() + DISCUSSION_LIMIT_MS;
  const remainingMs = deadline - nowMs;
  const expired = remainingMs <= 0;
  const totalSeconds = Math.ceil(Math.abs(remainingMs) / 1000);
  const mm = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const ss = String(totalSeconds % 60).padStart(2, "0");
  return {
    remainingMs,
    expired,
    fractionLeft: Math.max(0, Math.min(1, remainingMs / DISCUSSION_LIMIT_MS)),
    label: expired ? `讨论已超时 ${mm}:${ss}` : `讨论剩余 ${mm}:${ss}`,
  };
}

function discussingAgeLabel(task: Task, nowMs: number): string {
  return discussionInfo(task, nowMs).label;
}

// 传送门入口清单由服务端 getPortalSpaces 下发，仅老板可见（共享员工
// 拿不到其他空间的名字和 slug）。

function isOverdue(task: Task): boolean {
  if (!task.dueDate || task.status === "done") return false;
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  return task.dueDate < todayStr;
}

const inputCls =
  "w-full rounded-xl border border-[var(--control-border)] bg-[var(--input)] px-3 py-2 text-base text-[var(--text)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--link)]";
const labelCls = "block text-sm font-medium text-[var(--dim)] mb-1";
const primaryBtn =
  "rounded-xl bg-[var(--accent)] px-4 py-2 font-semibold text-[var(--on-accent)] disabled:opacity-50";
const ghostBtn =
  "rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-medium text-[var(--text)] disabled:opacity-50";

// 记一条发言/报到/回话：记完立刻在他头顶气泡冒一次。老板代记员工
// 在连接里的回复，或员工自己记自己的（服务端按身份认人）。
function SpeechRecorder({
  authorMemberId,
  authorName,
  onRecorded,
}: {
  authorMemberId: number;
  authorName: string;
  onRecorded: (msg: string) => void;
}) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [kind, setKind] = useState<"checkin" | "reply" | "message">("reply");
  const [error, setError] = useState("");
  const record = useMutation({
    mutationFn: () => api.recordSpeech({ body: text.trim(), kind, authorMemberId }),
    onSuccess: (result) => {
      setText("");
      setError("");
      onRecorded(`${result.authorName} 的发言已上气泡`);
    },
    onError: (err) => {
      setError(err instanceof Error && err.message ? err.message : "记发言失败，再试一次。");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["office"] }),
  });
  const submit = () => {
    if (!text.trim()) {
      setError("写一句原话再记。");
      return;
    }
    setError("");
    record.mutate();
  };
  return (
    <form
      className="mt-3 rounded-2xl bg-[var(--surface-alt)]/70 px-3.5 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label
        className="text-sm font-bold"
        htmlFor={`speech-recorder-${authorMemberId}`}
      >
        记一条{authorName}的发言
      </label>
      <p className="mt-0.5 text-xs text-[var(--dim)]">
        报到、回话、日常发言都记这里，新发言到达时在他头顶气泡冒一次；开会意见去任务板提。
      </p>
      <div className="mt-2 flex gap-2">
        <select
          aria-label="发言类型"
          className="shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm"
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof kind)}
        >
          <option value="checkin">报到</option>
          <option value="reply">回话</option>
          <option value="message">发言</option>
        </select>
        <input
          {...FIELDS.recordSpeech.body}
          id={`speech-recorder-${authorMemberId}`}
          className={inputCls}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="比如：报到，联络岗在岗"
        />
        <button
          type="submit"
          className={`${primaryBtn} shrink-0`}
          disabled={record.isPending}
        >
          {record.isPending ? "记…" : "上气泡"}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-sm font-medium text-[var(--coral)]">
          {error}
        </p>
      )}
    </form>
  );
}

export function App() {
  const officeTheme=useOfficeTheme();
  const queryClient = useQueryClient();
  // Poll so replies recorded elsewhere (the boss collecting 报到/回话/
  // opinions from the employee connections) land in the office — and
  // pop up in the speaker's bubble — without reopening the page.
  // Faster while a discussion is running.
  const office = useQuery({
    queryKey: ["office"],
    queryFn: () => api.getOffice({}),
    refetchInterval: (query) =>
      query.state.data?.tasks.some((t) => t.status === "discussing") ? 8_000 : 20_000,
    // Freshness over cache: the SDK defaults (30s staleTime, no focus
    // refetch) plus background-tab polling pauses left the web page
    // showing hours-old tasks when the owner came back to the tab.
    // This query is small; always revalidate on return.
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchOnMount: true,
  });
  const expansionLive=useLiveExpansion(args=>api.readActiveExpansion(args),office.data?.initialized===true);
  const viewer = useSpaceViewer();
  // Shared employees join the meeting: 提意见、定结论方案. Developing,
  // dispatching and management stay the boss's. (The server enforces
  // this too — hiding buttons is just manners.)
  const readOnly = viewer != null && !viewer.you.owner;
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["office"] });

  // Coming back to the tab/window (or a bfcache restore in a web
  // browser) refreshes the office immediately instead of waiting for
  // the next poll tick — the poll pauses while the tab is hidden, so
  // without this the tasks on screen can be from hours ago.
  useEffect(() => {
    const refreshOnReturn = () => {
      if (document.visibilityState === "visible") {
        void queryClient.invalidateQueries({ queryKey: ["office"] });
      }
    };
    document.addEventListener("visibilitychange", refreshOnReturn);
    window.addEventListener("pageshow", refreshOnReturn);
    window.addEventListener("focus", refreshOnReturn);
    return () => {
      document.removeEventListener("visibilitychange", refreshOnReturn);
      window.removeEventListener("pageshow", refreshOnReturn);
      window.removeEventListener("focus", refreshOnReturn);
    };
  }, [queryClient]);

  // Stale cached page (server build is newer): if that is known
  // right after opening, fetch the new version automatically —
  // nobody should have to hunt for a refresh button, and the old
  // button's plain reload just re-served the cache. One attempt
  // per build tag per tab session, so a page that stays stale
  // (gateway still serving the old copy) shows the banner button
  // instead of reload-looping. Detected later (a new build lands
  // while the office is open), only the banner shows, so nobody
  // loses text they are typing to a surprise reload.
  const [refreshingVersion, setRefreshingVersion] = useState(false);
  const [versionOpen,setVersionOpen]=useState(false);
  const serverBuildTag = office.data?.buildTag;
  useEffect(() => {
    if (!serverBuildTag || serverBuildTag <= OFFICE_BUILD_TAG) return;
    // Detected long after opening (a new build landed mid-session):
    // banner only, never a surprise reload. Checked BEFORE burning
    // the once-per-tag attempt — a slow phone cold load used to eat
    // the attempt here and then never auto-refresh at all.
    if (performance.now() > 45_000) return;
    const key = `office-fresh-${serverBuildTag}`;
    let tried = false;
    try {
      tried = window.sessionStorage.getItem(key) === "1";
      if (!tried) window.sessionStorage.setItem(key, "1");
    } catch {
      // No session storage: fall through to the banner button.
      return;
    }
    if (tried) return;
    setRefreshingVersion(true);
    void refreshToNewVersion();
  }, [serverBuildTag]);

  // The 3D scene loads after the data (see the type-only import at the
  // top): until it lands, a function panel stands in so the task board
  // opens right away. A failed chunk load offers a retry instead of a
  // dead page.
  const [SceneComp, setSceneComp] = useState<ComponentType<OfficeSceneProps> | null>(null);
  const [sceneLoadFailed, setSceneLoadFailed] = useState(false);
  const [sceneLoadEpoch, setSceneLoadEpoch] = useState(0);
  useEffect(() => {
    let cancelled = false;
    import("./OfficeScene").then(
      (mod) => {
        if (cancelled) return;
        setSceneComp(() => mod.OfficeScene);
        setSceneLoadFailed(false);
      },
      () => {
        if (!cancelled) setSceneLoadFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [sceneLoadEpoch]);

  useEffect(()=>{
    if(office.isPending)showStartup("正在连接事务所","等待成员和当前任务，尚未开始场景下载。");
    else if(!office.data)finishStartup("application-error"); // expose the existing RPC retry UI
    else if(sceneLoadFailed)finishStartup("application-error"); // expose the actual module retry UI
    else if(!SceneComp)showStartup("正在加载场景引擎","浏览器模块下载进度不可直接观测。");
  },[office.isPending,!!office.data,sceneLoadFailed,!!SceneComp]);

  // Game-style drawer opened from scene objects (公告栏/任务板/老板桌/…).
  const [drawer, setDrawer] = useState<
    | { kind: HotspotId | "autonomy" }
    | { kind: "member"; id: number }
    | { kind: "taskDetail"; id: number }
    | null
  >(null);
  // Opening a drawer (task board above all) revalidates first if the
  // data is more than a few seconds old, so what opens is current —
  // not whatever the last poll happened to leave behind.
  useEffect(() => {
    if (drawer && Date.now() - office.dataUpdatedAt > 4_000) {
      void office.refetch();
    }
    // Only the drawer opening should trigger this, not every poll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawer]);
  // Task card inline boxes: 提意见 / 定结论 / 交汇报 each expand in place.
  const [opinionTaskId, setOpinionTaskId] = useState<number | null>(null);
  const [opinionText, setOpinionText] = useState("");
  const [opinionError, setOpinionError] = useState("");
  // Whose opinion the boss is recording (0 = boss himself).
  const [opinionAuthorId, setOpinionAuthorId] = useState(0);
  const [conclusionTaskId, setConclusionTaskId] = useState<number | null>(null);
  const [conclusionText, setConclusionText] = useState("");
  const [conclusionError, setConclusionError] = useState("");
  const [reportingTaskId, setReportingTaskId] = useState<number | null>(null);
  const [reportText, setReportText] = useState("");
  const [reportError, setReportError] = useState("");
  // Five faces live as a small stacked pile in the bottom-left corner;
  // tapping the pile fans them out, tapping again tucks them back.
  const [hudExpanded, setHudExpanded] = useState(false);
  // Who the third-person camera follows / WASD drives (0 = boss
  // 安静）. Picked from the expanded bottom avatar menu, remembered
  // in this browser so reopening resumes operating the same person.
  const [controlledId, setControlledId] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem("y2-office-controlled-id"));
      return Number.isInteger(saved) && saved >= 0 ? saved : 0;
    } catch {
      return 0;
    }
  });
  useEffect(()=>{
    if(!office.data)return;
    const valid=controlledId===0||office.data.members.some(m=>m.id===controlledId);
    if(!valid)setControlledId(0);
    try{if(!readOnly)window.localStorage.setItem("y2-office-controlled-id",String(valid?controlledId:0));}catch{/* storage unavailable */}
  },[controlledId,office.data,readOnly]);
  const autonomy=useAutonomy(viewer?.you.owner===true,drawer!=null,controlledId);
  // The record player: local WebAudio playback, open to everyone in the
  // office — visiting employees can put a record on too.
  const player = useMusicPlayer();
  const [taskError, setTaskError] = useState("");
  const [annError, setAnnError] = useState("");
  const [memberError, setMemberError] = useState("");
  const [notices,setNotices]=useState<Notice[]>([]);
  const noticeId=useRef(0);
  const showNotice=useCallback((msg:string,kind:"success"|"error"="success")=>{
    const value={id:++noticeId.current,text:msg,kind,count:1,omitted:0};
    setNotices(queue=>enqueueNotice(queue,value));
  },[]);
  const expansionErrorShown=useRef(false);
  useEffect(()=>{
    if(expansionLive.isError&&!expansionErrorShown.current){
      expansionErrorShown.current=true;showNotice("扩建版本检查失败，保留当前地图。","error");
    }else if(expansionLive.isSuccess)expansionErrorShown.current=false;
  },[expansionLive.isError,expansionLive.isSuccess,showNotice]);
  const closeNotice=useCallback((id:number)=>setNotices(queue=>dismissNotice(queue,id)),[]);
  const pickControlled = (personId: number) => {
    setControlledId(personId);
    try {window.localStorage.setItem("y2-office-controlled-id", String(personId));} catch {/* unavailable */}
    setHudExpanded(false);
  };
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: "member" | "task" | "announcement";
    id: number;
    label: string;
  } | null>(null);
  // Clock for the 10-minute discussion countdown: ticks every second
  // while a discussion is open so 讨论剩余 mm:ss visibly counts down
  // (and flips to 已超时 on its own), slower when nothing is discussing.
  const [nowMs, setNowMs] = useState(() => Date.now());
  // If the first load drags (slow network), offer a retry instead
  // of leaving the owner staring at the loading line.
  const [loadSlow, setLoadSlow] = useState(false);
  useEffect(() => {
    if (!office.isPending) return;
    const timer = window.setTimeout(() => setLoadSlow(true), 8_000);
    return () => window.clearTimeout(timer);
  }, [office.isPending]);
  const hasDiscussing = (office.data?.tasks ?? []).some((t) => t.status === "discussing");
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), hasDiscussing ? 1_000 : 30_000);
    return () => window.clearInterval(timer);
  }, [hasDiscussing]);

  // New task: one line at the top starts a meeting discussion;
  // priority / due / description hide behind the optional expander.
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");
  const [taskPriority, setTaskPriority] = useState<Priority>("normal");
  const [taskDue, setTaskDue] = useState("");
  const [taskOptionsOpen, setTaskOptionsOpen] = useState(false);

  // Announcement form
  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [annPinned, setAnnPinned] = useState(false);

  // Member form
  const [memberFormOpen, setMemberFormOpen] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<number | null>(null);
  const [mName, setMName] = useState("");
  const [mRole, setMRole] = useState("团队成员");
  const [mColor, setMColor] = useState(PALETTE[0] ?? "#2563eb");
  const [mStatus, setMStatus] = useState<MemberStatus>("idle");

  const onError = (fallback: string) => () => {
    showNotice(fallback, "error");
  };

  const initialize = useMutation({
    mutationFn: () => api.initializeOffice({}),
    onSuccess: () => showNotice("已开张"),
    onError: onError("开张失败"),
    onSettled: invalidate,
  });

  const setMemberStatus = useMutation({
    mutationFn: (args: { id: number; status: MemberStatus }) => api.setMemberStatus(args),
    onError: onError("切换失败"),
    onSettled: invalidate,
  });

  const saveMember = useMutation({
    mutationFn: async () => {
      if (editingMemberId != null) {
        await api.updateMember({
          id: editingMemberId,
          name: mName.trim(),
          role: mRole.trim(),
          status: mStatus,
          color: mColor,
        });
      } else {
        await api.addMember({
          name: mName.trim(),
          role: mRole.trim(),
          color: mColor,
        });
      }
    },
    onSuccess: () => {
      showNotice(editingMemberId != null ? "已保存" : "已入职");
      setMemberFormOpen(false);
      setEditingMemberId(null);
    },
    onError: onError("保存失败"),
    onSettled: invalidate,
  });

  const saveTask = useMutation({
    mutationFn: () =>
      api.createTask({
        title: taskTitle.trim(),
        description: taskDesc.trim(),
        priority: taskPriority,
        dueDate: taskDue || null,
      }),
    onSuccess: (result) => {
      // 发任务即开会：服务端已立刻触发老板去喊人；触发成功不等于
      // 消息发了，老板发完会回任务卡确认，没确认会自动再喊。
      if (result.meetingTriggerStatus === "started") {
        showNotice("老板代理已启动，请在任务卡查看派发与本人回执");
      } else {
        showNotice("任务已发，喊人触发失败，看任务卡重试", "error");
      }
      setTaskTitle("");
      setTaskDesc("");
      setTaskDue("");
      setTaskPriority("normal");
      setTaskOptionsOpen(false);
    },
    onError: onError("发任务失败"),
    onSettled: invalidate,
  });

  // 触发失败/老任务没触发过：老板点一下立刻重新喊人开会。
  const retryMeeting = useMutation({
    mutationFn: (args: { id: number }) => api.retryMeetingTrigger(args),
    onSuccess: (result) => {
      if (result.meetingTriggerStatus === "started") showNotice("老板代理已启动，请在任务卡查看本轮进度");
      else showNotice("喊人触发又失败了，看任务卡错误", "error");
    },
    onError: (error) => {
      showNotice(error instanceof Error && error.message ? error.message.slice(0, 24) : "喊人失败", "error");
    },
    onSettled: invalidate,
  });

  // Only the exact runtime-authenticated receipt can supply an employee reply.
  // Dispatch is pending; older cached servers or disconnected roles fail closed.
  const encounterChat = useMutation({
    mutationFn: ({signal,...args}:EncounterInput&{signal:AbortSignal}) => awaitVerifiedEncounter(args,{
      start:input=>api.encounterChat(input),
      receipt:key=>api.getEncounterReceipt(key),
      cancel:key=>api.cancelEncounterReceipt(key),
    },signal),
    onSettled: invalidate,
  });

  // 提意见： known employees speak as themselves (server matches their
  // identity); owner-recorded employee words are explicitly transcription.
  const addOpinion = useMutation({
    mutationFn: (args: { id: number; body: string; authorMemberId: number | null; roundStartedAt: string }) =>
      api.addOpinion(args),
    onSuccess: (result) => {
      showNotice(`${result.authorName} 已提意见`);
      setOpinionTaskId(null);
      setOpinionText("");
      setOpinionError("");
    },
    onError: (error) => {
      setOpinionError(error instanceof Error && error.message ? error.message : "提意见失败，再试一次。");
    },
    onSettled: invalidate,
  });

  const setConclusion = useMutation({
    mutationFn: (args: { id: number; conclusion: string; roundStartedAt: string }) => api.setConclusion(args),
    onSuccess: () => {
      showNotice(readOnly ? "已出结论" : "已出结论，认领开发");
      setConclusionTaskId(null);
      setConclusionText("");
      setConclusionError("");
    },
    onError: (error) => {
      setConclusionError(error instanceof Error && error.message ? error.message : "定结论失败，再试一次。");
    },
    onSettled: invalidate,
  });

  // 结论定了，老板一键认领开发。
  const bossClaimTask = useMutation({
    mutationFn: (args: { id: number }) => api.bossClaimTask(args),
    onSuccess: () => showNotice("老板开干"),
    onError: (error) => {
      showNotice(error instanceof Error && error.message ? error.message.slice(0, 18) : "认领失败", "error");
    },
    onSettled: invalidate,
  });

  const bulkStatus = useMutation({
    mutationFn: async (args: { ids: number[]; status: MemberStatus; message: string }) => {
      for (const id of args.ids) await api.setMemberStatus({ id, status: args.status });
      return args.message;
    },
    onSuccess: (message) => showNotice(message),
    onError: onError("切换失败"),
    onSettled: invalidate,
  });

  const setTaskStatus = useMutation({
    mutationFn: (args: { id: number; status: TaskStatus; report?: string }) =>
      api.setTaskStatus(args),
    onError: onError("更新失败"),
    onSettled: invalidate,
  });

  // Hand in the one-line report and finish the task in the same tap.
  const submitReport = useMutation({
    mutationFn: (args: { id: number; report: string }) => api.submitReport(args),
    onSuccess: () => {
      showNotice("汇报已交");
      setReportingTaskId(null);
      setReportText("");
      setReportError("");
    },
    onError: (error) => {
      setReportError(
        error instanceof Error && error.message ? error.message : "交汇报失败，再试一次。",
      );
    },
    onSettled: invalidate,
  });

  const createAnnouncement = useMutation({
    mutationFn: () =>
      api.createAnnouncement({ title: annTitle.trim(), body: annBody.trim(), pinned: annPinned }),
    onSuccess: () => {
      showNotice("已发布");
      setAnnTitle("");
      setAnnBody("");
      setAnnPinned(false);
    },
    onError: onError("发布失败"),
    onSettled: invalidate,
  });

  const togglePin = useMutation({
    mutationFn: (args: { id: number; pinned: boolean }) => api.toggleAnnouncementPin(args),
    onError: onError("操作失败"),
    onSettled: invalidate,
  });

  const doDelete = useMutation({
    mutationFn: async () => {
      if (!confirmDelete) return;
      if (confirmDelete.kind === "member") await api.deleteMember({ id: confirmDelete.id });
      if (confirmDelete.kind === "task") await api.deleteTask({ id: confirmDelete.id });
      if (confirmDelete.kind === "announcement")
        await api.deleteAnnouncement({ id: confirmDelete.id });
    },
    onSuccess: () => {
      showNotice("已删除");
      if (confirmDelete?.kind === "member") setDrawer(null);
      setConfirmDelete(null);
    },
    onError: onError("删除失败"),
    onSettled: invalidate,
  });

  const data = office.data;
  const members = useMemo(() => data?.members ?? [], [data]);
  // Remembered controlled person may have left the team: fall back
  // to the boss instead of operating a ghost.
  useEffect(() => {
    if (data && controlledId !== 0 && !members.some((m) => m.id === controlledId)) {
      setControlledId(0);
    }
  }, [data, members, controlledId]);
  const tasks = useMemo(() => data?.tasks ?? [], [data]);
  const taskBoardRows=useMemo(()=>data?currentTaskBoardRows(tasks):undefined,[data,tasks]);
  const liveFeedEnabled=useMemo(()=>resolveLiveFeedEnabled(typeof window!=="undefined"?window.location.search:""),[]);
  const liveFeedItems=useMemo(()=>liveFeedEnabled&&data?buildLiveFeed({tasks:data.tasks,announcements:data.announcements,speeches:data.speeches.filter(s=>(s.source==="verified"||s.source==="owner")&&s.currentRound),activity:data.activity}):[],[liveFeedEnabled,data]);

  const stats = useMemo(
    () => ({
      members: members.length,
      idle: members.filter((m) => m.status === "idle").length,
      meeting: members.filter((m) => m.status === "meeting").length,
      discussing: tasks.filter((t) => t.status === "discussing").length,
      concluded: tasks.filter((t) => t.status === "concluded").length,
      bossDoing: tasks.filter((t) => t.status === "boss_doing").length,
      done: tasks.filter((t) => t.status === "done").length,
    }),
    [members, tasks],
  );
  const attentionCount = stats.discussing + stats.concluded;
  // Discussions past the 10-minute limit: the boss stops waiting and
  // concludes from whatever opinions exist (even none).
  const expiredDiscussing = tasks.filter(
    (t) => t.status === "discussing" && discussionInfo(t, nowMs).expired,
  );

  // Only the boss develops: doingTitles[0] is his current task, which
  // seats him at his desk typing in the scene.
  const doingTitles = useMemo(() => {
    const map: Record<number, string> = {};
    const current = tasks.find((t) => t.status === "boss_doing");
    if (current) map[0] = current.title;
    return map;
  }, [tasks]);

  // While a task is being discussed, everyone not offline is at the
  // meeting table in the scene — except busy members, who stay at
  // their own desk working instead of wandering over.
  const sceneMembers = useMemo(
    () =>
      stats.discussing > 0
        ? members.map((m) =>
            m.status === "offline" || m.status === "busy"
              ? m
              : { ...m, status: "meeting" as const },
          )
        : members,
    [members, stats.discussing],
  );

  // Everyone's real words, merged from every channel: discussion
  // opinions on task cards, 报到/回话/发言 recorded with recordSpeech,
  // and the boss's conclusions. A new one pops in their chat bubble
  // once when it arrives; the full list shows in their drawer.
  interface SpeechItem {
    key: string;
    authorName: string;
    kindLabel: string;
    body: string;
    at: number;
    taskId?: number;
    taskTitle?: string;
    historical?: boolean;
  }
  const speechItems = useMemo<SpeechItem[]>(() => {
    const kindLabel = { checkin: "报到", reply: "回话", message: "发言" } as const;
    const items: SpeechItem[] = [];
    for (const task of tasks) {
      for (const opinion of task.opinions) {
        items.push({
          key: `op-${opinion.id}`,
          authorName: opinion.authorName,
          kindLabel: opinion.source === "legacy" ? "历史意见（未核验）" : !opinion.currentRound ? "上一轮意见" : opinion.source === "transcribed" ? "转述意见" : "讨论意见",
          historical: !opinion.currentRound || opinion.source === "legacy",
          body: opinion.body,
          at: new Date(opinion.createdAt).getTime(),
          taskId: task.id,
          taskTitle: task.title,
        });
      }
      if (task.conclusion && task.conclusionAt) {
        items.push({
          key: `conclusion-${task.id}-${task.conclusionAt}`,
          authorName: "老板安静",
          kindLabel: "结论",
          body: task.conclusion,
          at: new Date(task.conclusionAt).getTime(),
          taskId: task.id,
          taskTitle: task.title,
        });
      }
    }
    for (const speech of data?.speeches ?? []) {
      items.push({
        key: `speech-${speech.id}`,
        authorName: speech.authorName,
        kindLabel: speech.source === "legacy" ? "历史发言（未核验）" : !speech.currentRound ? "上一轮发言" : speech.source === "transcribed" ? "转述发言" : kindLabel[speech.kind],
        historical: !speech.currentRound || speech.source === "legacy",
        ...(speech.taskId != null ? { taskId: speech.taskId } : {}),
        body: speech.body,
        at: new Date(speech.createdAt).getTime(),
      });
    }
    return items.sort((a, b) => b.at - a.at);
  }, [tasks, data]);

  // Latest speech per person for the scene bubbles (0 = boss). While a
  // discussion is running only this round's words bubble — opinions on
  // the discussing task and 报到/回话 since it started — so nobody
  // repeats last meeting's line at the table. Otherwise the latest
  // within 48 hours (a week for opinions on still-open tasks).
  const latestSpeeches = useMemo<Record<number, SceneSpeech | undefined>>(() => {
    const now = Date.now();
    const discussing = tasks.filter((t) => t.status === "discussing");
    const discussStart =
      discussing.length > 0
        ? Math.min(
            ...discussing.map((t) =>
              new Date(t.discussionStartedAt ?? t.createdAt).getTime(),
            ),
          )
        : null;
    const taskStatus = new Map(tasks.map((t) => [t.id, t.status]));
    const eligible = (item: SpeechItem): boolean => {
      if(item.historical)return false;
      if (discussStart != null) {
        if (item.taskId != null) return taskStatus.get(item.taskId) === "discussing";
        return item.at >= discussStart - 10 * 60_000;
      }
      const age = now - item.at;
      if (item.taskId != null && taskStatus.get(item.taskId) !== "done") {
        return age < 7 * 24 * 3600_000;
      }
      return age < 48 * 3600_000;
    };
    const map: Record<number, SceneSpeech | undefined> = {};
    for (const item of speechItems) {
      if (!eligible(item)) continue;
      const memberId =
        item.authorName === "老板安静"
          ? 0
          : members.find((m) => m.name === item.authorName)?.id;
      if (memberId == null || map[memberId]) continue;
      map[memberId] = {
        id: item.key,
        text: item.body,
        kindLabel: item.kindLabel,
        taskId: item.taskId,
        at: item.at,
      };
    }
    if(viewer?.you.owner===true&&discussStart===null)for(const speech of autonomy.state.data?.recentSpeech??[]){
      const existing=map[speech.memberId];
      if(!existing||speech.at>existing.at)map[speech.memberId]={id:"autonomy-"+speech.id,text:speech.text,kindLabel:"AI 自由发挥",at:speech.at};
    }
    return map;
  }, [speechItems, tasks, members, autonomy.state.data?.recentSpeech,viewer?.you.owner]);

  // No filters, no search: 讨论中在最上面，已出结论、老板开发中其次，
  // 已完成沉底直接亮汇报。Server order holds within each group.
  const sortedTasks = useMemo(() => {
    const rank = (t: Task) =>
      t.status === "discussing" ? 0 : t.status === "concluded" ? 1 : t.status === "boss_doing" ? 2 : 3;
    return [...tasks].sort((a, b) => rank(a) - rank(b));
  }, [tasks]);

  // Who the viewer is in the office, when they're a known shared employee.
  const viewerMemberId = data?.viewerMemberId ?? null;
  const viewerMember = members.find((m) => m.id === viewerMemberId);
  // Boss and known employees can 提意见 / 定结论； only the boss develops.
  const canParticipate = !readOnly || viewerMemberId != null;
  // 传送门入口只给老板：员工打开书架只看到上锁提示，清单不下发。
  const portalSpaces = useQuery({
    queryKey: ["portal-spaces"],
    queryFn: () => api.getPortalSpaces({}),
    enabled: drawer?.kind === "portal" && !readOnly,
  });

  function openTaskDetail(task: Task) {
    setDrawer({ kind: "taskDetail", id: task.id });
  }

  function handleOpinionTap(task: Task) {
    setOpinionTaskId(opinionTaskId === task.id ? null : task.id);
    setOpinionText("");
    setOpinionError("");
    setConclusionTaskId(null);
    setReportingTaskId(null);
  }

  function handleConclusionTap(task: Task) {
    setConclusionTaskId(conclusionTaskId === task.id ? null : task.id);
    setConclusionText(task.conclusionAt ? task.conclusion : "");
    setConclusionError("");
    setOpinionTaskId(null);
    setReportingTaskId(null);
  }

  function handleReportTap(task: Task) {
    setReportingTaskId(reportingTaskId === task.id ? null : task.id);
    setReportText("");
    setReportError("");
    setOpinionTaskId(null);
    setConclusionTaskId(null);
  }

  function submitOpinionFor(task: Task) {
    if (!opinionText.trim()) {
      setOpinionError("写一句你的看法再发。");
      return;
    }
    setOpinionError("");
    addOpinion.mutate({
      id: task.id,
      body: opinionText.trim(),
      authorMemberId: readOnly ? null : opinionAuthorId,
      roundStartedAt: task.discussionStartedAt ?? task.createdAt,
    });
  }

  function submitConclusionFor(task: Task) {
    if (!conclusionText.trim()) {
      setConclusionError("写清结论方案再交给老板。");
      return;
    }
    setConclusionError("");
    setConclusion.mutate({ id: task.id, conclusion: conclusionText.trim(), roundStartedAt: task.discussionStartedAt ?? task.createdAt });
  }

  function submitReportFor(task: Task) {
    if (!reportText.trim()) {
      setReportError("写一句话结果再交。");
      return;
    }
    setReportError("");
    submitReport.mutate({ id: task.id, report: reportText.trim() });
  }

  function openAddMember() {
    setEditingMemberId(null);
    setMName("");
    setMRole("团队成员");
    setMColor(PALETTE[members.length % PALETTE.length] ?? "#2563eb");
    setMStatus("idle");
    setMemberFormOpen(true);
    setDrawer({ kind: "team" });
    window.setTimeout(
      () => document.getElementById("member-form")?.scrollIntoView({ behavior: "smooth", block: "start" }),
      80,
    );
  }

  function openEditMember(member: Member) {
    setEditingMemberId(member.id);
    setMName(member.name);
    setMRole(member.role);
    setMColor(member.color);
    setMStatus(member.status);
    setMemberFormOpen(true);
    setDrawer({ kind: "team" });
    window.setTimeout(
      () => document.getElementById("member-form")?.scrollIntoView({ behavior: "smooth", block: "start" }),
      80,
    );
  }

  function submitTask(e: FormEvent) {
    e.preventDefault();
    if (!taskTitle.trim()) {
      setTaskError("先写清楚要讨论什么事，再发出去。");
      return;
    }
    setTaskError("");
    saveTask.mutate();
  }

  function submitAnnouncement(e: FormEvent) {
    e.preventDefault();
    if (!annTitle.trim()) {
      setAnnError("公告得有个标题。");
      return;
    }
    setAnnError("");
    createAnnouncement.mutate();
  }

  function submitMember(e: FormEvent) {
    e.preventDefault();
    if (!mName.trim() || !mRole.trim()) {
      setMemberError("名字和岗位都要填。");
      return;
    }
    setMemberError("");
    saveMember.mutate();
  }

  if (office.isPending) {
    return (
      <div className="min-h-screen bg-[var(--bg)] px-4 py-16 text-center text-[var(--dim)]">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <p>正在打开办公室的门……</p>
        {loadSlow && (
          <>
            <p className="mt-3 text-sm">等得有点久了，可能是网络慢。</p>
            <button
              type="button"
              className={`${primaryBtn} mt-4`}
              onClick={() => {
                setLoadSlow(false);
                void office.refetch();
              }}
            >
              再试一次
            </button>
          </>
        )}
      </div>
    );
  }

  // Only a first load with nothing to show gets the error page. A
  // failed background refresh keeps the last good data on screen (with
  // a stale-data banner below) instead of replacing the whole office.
  if (!data) {
    return (
      <div className="min-h-screen bg-[var(--bg)] px-4 py-16 text-center">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <p className="text-[var(--text)]">办公室的门卡住了，没打开。</p>
        <button type="button" className={`${primaryBtn} mt-4`} onClick={() => office.refetch()}>
          再试一次
        </button>
      </div>
    );
  }

  // ---- Game-style drawer opened from scene objects ----
  const drawerMember =
    drawer?.kind === "member" ? members.find((m) => m.id === drawer.id) : undefined;
  const drawerTask =
    drawer?.kind === "taskDetail" ? tasks.find((t) => t.id === drawer.id) : undefined;
  const drawerTitle =
    drawer?.kind === "autonomy" ? "AI 自由发挥" : drawer?.kind === "announcements"
      ? "公告栏"
      : drawer?.kind === "tasks"
        ? "任务板"
        : drawer?.kind === "team"
          ? "老板桌 · 团队"
          : drawer?.kind === "meeting"
            ? "会议桌"
            : drawer?.kind === "coffee"
              ? "咖啡角"
              : drawer?.kind === "sofa"
                ? "休息区"
                : drawer?.kind === "music"
                  ? "唱片机"
                  : drawer?.kind === "portal"
                    ? "传送门 · 其他空间"
                  : drawer?.kind === "taskDetail"
                    ? "任务详情"
                    : drawerMember
                  ? drawerMember.name
                  : "";

  function memberRow(member: Member, onTap: () => void) {
    const avatar = avatarForMember(member.name);
    const discussingTitle = tasks.find((t) => t.status === "discussing")?.title;
    return (
      <button
        key={member.id}
        type="button"
        className="flex w-full items-center gap-3 rounded-2xl bg-[var(--surface-alt)]/70 px-3 py-2.5 text-left transition-transform active:scale-[0.98]"
        onClick={onTap}
      >
        {avatar ? (
          <img loading="lazy" decoding="async"
            src={avatar.url} onError={onAvatarError}
            alt=""
            className="h-10 w-10 shrink-0 rounded-xl object-cover"
            style={{ objectPosition: avatar.objPos, boxShadow: `0 0 0 2px ${member.color}` }}
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-black text-white"
            style={{ backgroundColor: member.color }}
          >
            {member.name.slice(0, 1)}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold leading-tight">{member.name}</span>
          <span className="block truncate text-xs text-[var(--dim)]">
            {discussingTitle && member.status !== "offline"
              ? `开会讨论：${discussingTitle}`
              : STATUS_LABEL[member.status]}
          </span>
        </span>
        <span
          aria-hidden="true"
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: STATUS_DOT[member.status] }}
        />
      </button>
    );
  }

  // Who has spoken on a task (distinct employees; the boss's own
  // opinion doesn't count toward the 已提意见人数）.
  function currentOpinions(task:Task){return task.opinions.filter(o=>o.currentRound);}
  function spokeMembers(task: Task): Member[] {
    const names = new Set(currentOpinions(task).filter(o=>o.verifiedIdentity).map((o) => o.authorName));
    return members.filter((m) => names.has(m.name));
  }

  // 未发言名单：还没在讨论记录里说过话的员工。
  function absentMembers(task: Task): Member[] {
    const names = new Set(spokeMembers(task).map(m=>m.name));
    return members.filter((m) => !names.has(m.name));
  }

  // 结论是在 10 分钟时限之后定的：卡上标注「超时定结论，缺席：谁」。
  function conclusionTimedOut(task: Task): boolean {
    if (!task.conclusionAt || !task.discussionDeadlineAt) return false;
    return new Date(task.conclusionAt).getTime() > new Date(task.discussionDeadlineAt).getTime();
  }

  // 汇总已有意见生成结论草稿（可编辑，结论不能为空才能提交）。
  // 超时生成的草稿自带缺席标注。
  function conclusionDraft(task: Task): string {
    const absent = absentMembers(task).map((m) => m.name);
    const expired = discussionInfo(task, nowMs).expired;
    const head = expired
      ? `超时定结论，缺席：${absent.length > 0 ? absent.join("、") : "无"}。`
      : absent.length > 0
        ? `按已有意见推进（未发言：${absent.join("、")}）：`
        : "全员意见汇总，结论如下：";
    if (currentOpinions(task).length === 0) return `${head}\n方案：`;
    return `${head}\n${currentOpinions(task)
      .map((o) => `- ${o.authorName}（${o.authorRole}）：${o.body}`)
      .join("\n")}`;
  }

  function handleGenerateConclusion(task: Task) {
    setConclusionTaskId(task.id);
    setConclusionText(task.conclusionAt && task.conclusion ? task.conclusion : conclusionDraft(task));
    setConclusionError("");
    setOpinionTaskId(null);
    setReportingTaskId(null);
  }

  // 讨论倒计时 + 已提意见人数：10 分钟限时一眼看清，超时变珊瑚色，
  // 明说不等齐四个人、老板按已有意见定结论。
  function discussionMeter(task: Task) {
    if (task.status !== "discussing") return null;
    const info = discussionInfo(task, nowMs);
    const spoke = spokeMembers(task);
    const spokeIds = new Set(spoke.map((m) => m.id));
    const barColor = info.expired
      ? "var(--coral)"
      : info.remainingMs < 120_000
        ? "#d97706"
        : "#3b82f6";
    return (
      <div
        role="status"
        aria-label={`${info.label}，已提意见 ${spoke.length}/${members.length} 人`}
        className={`mt-3 rounded-2xl px-3.5 py-3 ring-1 ${
          info.expired
            ? "bg-[var(--danger-solid)]/15 ring-[var(--coral)]/60"
            : "bg-[var(--primary-solid)]/10 ring-[#3b82f6]/40"
        }`}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <span
            className={`text-base font-black tabular-nums ${
              info.expired ? "text-[var(--coral)]" : "text-[var(--link)]"
            }`}
          >
            {info.label}
            <span className="ml-1.5 text-xs font-bold text-[var(--dim)]">限时 10 分钟</span>
          </span>
          <span className="text-sm font-bold">
            已提意见 {spoke.length}/{members.length} 人
            <span className="ml-1.5 font-medium text-[var(--dim)]">本轮 {currentOpinions(task).length} 条</span>
          </span>
        </div>
        <div
          aria-hidden="true"
          className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface-alt)]"
        >
          <div
            className="h-full rounded-full transition-[width] duration-1000 ease-linear"
            style={{ width: `${Math.round(info.fractionLeft * 100)}%`, backgroundColor: barColor }}
          />
        </div>
        <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1.5">
          {members.map((member) => {
            const hasSpoke = spokeIds.has(member.id);
            const avatar = avatarForMember(member.name);
            return (
              <span
                key={member.id}
                className={`inline-flex items-center gap-1.5 text-xs ${
                  hasSpoke ? "font-bold" : "font-medium text-[var(--dim)]"
                }`}
              >
                {avatar ? (
                  <img loading="lazy" decoding="async"
                    src={avatar.url} onError={onAvatarError}
                    alt=""
                    className={`h-6 w-6 rounded-full object-cover ${hasSpoke ? "" : "opacity-40 grayscale"}`}
                    style={{
                      objectPosition: avatar.objPos,
                      boxShadow: hasSpoke ? `0 0 0 2px ${member.color}` : "0 0 0 1.5px var(--border)",
                    }}
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white ${
                      hasSpoke ? "" : "opacity-40 grayscale"
                    }`}
                    style={{ backgroundColor: member.color }}
                  >
                    {member.name.slice(0, 1)}
                  </span>
                )}
                {member.name}
                <span className={hasSpoke ? "text-[var(--mint)]" : ""}>{hasSpoke ? "已提" : "未提"}</span>
              </span>
            );
          })}
        </div>
        <p className="mt-2 text-xs font-semibold">
          {absentMembers(task).length > 0 ? (
            <>
              未发言：<span className="text-[var(--coral)]">{absentMembers(task).map((m) => m.name).join("、")}</span>
            </>
          ) : (
            <span className="text-[var(--mint)]">全员已发言</span>
          )}
        </p>
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--dim)]">
          {info.expired
            ? readOnly
              ? "讨论已超时，老板会按已有意见定结论开发，不等齐四个人；有补充现在提还来得及。"
              : "超时了，不等齐四个人——按已有意见点「定结论」，定完一键认领开发。"
            : readOnly
              ? "10 分钟内点下面醒目的「提意见」按你的岗位说；超时老板按已有意见定结论，不等齐。"
              : "发任务后启动老板代理；派发报告不代表实际收件。已连接员工 10 分钟内按本人身份提意见，超时按已有意见定结论，不等齐。你也可随时定结论，哪怕 0 意见。"}
        </p>
        {/* 代理启动、自报派发与本人回执是不同状态；历史确认不升级。 */}
        {task.meetingTriggerStatus === "started" && task.meetingCallConfirmedAt && (
          <p className="mt-2 text-xs font-bold text-[var(--mint)]">
            可联系成员均已本人回执（{formatTime(task.meetingCallConfirmedAt)} 确认）。
            {info.expired && !readOnly && (
              <button
                type="button"
                aria-label={`让老板安静再去催员工讨论任务「${task.title}」`}
                disabled={retryMeeting.isPending}
                className="ml-2 rounded-full bg-[var(--surface)] px-3 py-1 text-xs font-black text-[var(--coral)] ring-1 ring-[var(--coral)]/60 transition-transform active:scale-95 disabled:opacity-50"
                onClick={() => retryMeeting.mutate({ id: task.id })}
              >
                {retryMeeting.isPending ? "催人中…" : "老板再去催一遍"}
              </button>
            )}
          </p>
        )}
        {task.meetingTriggerStatus === "started" && !task.meetingCallConfirmedAt && (
          <div className="mt-2 rounded-xl bg-[var(--warning-solid)]/15 px-3 py-2 ring-1 ring-[#d97706]/50">
            <p className="text-xs font-bold text-[var(--warning-ink)]">
              老板代理已启动{task.meetingTriggerAt ? `（${formatTime(task.meetingTriggerAt)} 触发` : "（"}
              {task.meetingKickCount > 1 ? `，第 ${task.meetingKickCount} 次` : ""}），尚未核验全部本人回执。失败或缺少报告的目标可重试。
            </p>
            {!readOnly && (
              <button
                type="button"
                aria-label={`让老板安静立刻去喊员工开会讨论任务「${task.title}」`}
                disabled={retryMeeting.isPending}
                className="mt-2 w-full rounded-full bg-[var(--warning-solid)] px-4 py-2 text-sm font-black text-white shadow-lg transition-transform active:scale-95 disabled:opacity-50"
                onClick={() => retryMeeting.mutate({ id: task.id })}
              >
                {retryMeeting.isPending ? "喊人中…" : "老板去喊人开会"}
              </button>
            )}
          </div>
        )}
        {task.meetingCallNote && (
          <details key={task.discussionStartedAt + "/" + task.meetingKickCount}
            className="mt-2 rounded-xl bg-[var(--surface)] px-3 text-xs">
            <summary className="cursor-pointer py-3 font-bold">
              {task.meetingTargetCount > 0 && `本人回执 ${task.meetingTargetReplies}/${task.meetingTargetCount} · `}
              派发详情
            </summary>
            <p className="whitespace-pre-wrap break-words pb-3 leading-relaxed">{task.meetingCallNote}</p>
          </details>
        )}
        {task.meetingTriggerStatus === "pending" && (
          <p className="mt-2 text-xs font-bold text-[var(--warning-ink)]">正在触发老板去喊人开会……</p>
        )}
        {(task.meetingTriggerStatus === "failed" || task.meetingTriggerStatus === "none") && (
          <div className="mt-2 rounded-xl bg-[var(--danger-solid)]/15 px-3 py-2 ring-1 ring-[var(--coral)]/50">
            <p role="alert" className="text-xs font-bold text-[var(--coral)]">
              {task.meetingTriggerStatus === "failed"
                ? `派发或代理任务失败${task.meetingTriggerError ? `：${task.meetingTriggerError}` : ""}；成功与否以各人真实回执为准。`
                : "这个任务尚无本轮派发记录。"}
            </p>
            {!readOnly && (
              <button
                type="button"
                aria-label={`让老板安静去喊员工开会讨论任务「${task.title}」`}
                disabled={retryMeeting.isPending}
                className="mt-2 w-full rounded-full bg-[var(--danger-solid)] px-4 py-2 text-sm font-black text-white shadow-lg transition-transform active:scale-95 disabled:opacity-50"
                onClick={() => retryMeeting.mutate({ id: task.id })}
              >
                {retryMeeting.isPending ? "喊人中…" : "老板去喊人开会"}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  // 讨论意见列表：任务卡上直接记着谁按什么岗位说了什么。
  function opinionsList(task: Task, limit?: number) {
    if (task.opinions.length === 0) {
      return (
        <p className="mt-3 rounded-2xl bg-[var(--surface)]/70 px-3.5 py-2.5 text-sm text-[var(--dim)]">
          还没人提意见。10 分钟内按各自岗位说说看法；超时老板就按已有意见定结论，不等齐四个人。
        </p>
      );
    }
    const shown = limit ? task.opinions.slice(-limit) : task.opinions;
    const hidden = task.opinions.length - shown.length;
    return (
      <div className="mt-3 space-y-2">
        {hidden > 0 && (
          <p className="px-1 text-xs text-[var(--dim)]">前面还有 {hidden} 条意见，点标题看全部。</p>
        )}
        {shown.map((opinion) => {
          const isBoss = opinion.authorName === "老板安静";
          const member = members.find((m) => m.name === opinion.authorName);
          const avatar = isBoss ? BOSS_AVATAR : avatarForMember(opinion.authorName);
          const color = isBoss ? "#ff6b4a" : (member?.color ?? "#0f766e");
          return (
            <div key={opinion.id} className="flex items-start gap-2.5 rounded-2xl bg-[var(--surface)]/80 px-3 py-2.5">
              {avatar ? (
                <img loading="lazy" decoding="async"
                  src={avatar.url} onError={onAvatarError}
                  alt=""
                  className="h-8 w-8 shrink-0 rounded-full object-cover"
                  style={{ objectPosition: avatar.objPos, boxShadow: `0 0 0 1.5px ${color}` }}
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                  style={{ backgroundColor: color }}
                >
                  {opinion.authorName.slice(0, 1)}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold leading-tight">
                  {opinion.authorName}
                  <span className="ml-1.5 text-[var(--dim)]">{opinion.source==="legacy"?"历史未核验":!opinion.currentRound?"上一轮":opinion.source==="transcribed"?"转述":opinion.verifiedIdentity?"本人已验证":"老板本人"}</span>
                  {opinion.authorRole && (
                    <span className="ml-1.5 font-medium text-[var(--dim)]">{opinion.authorRole}</span>
                  )}
                  <span className="ml-1.5 font-normal text-[var(--dim)]">{formatTime(opinion.createdAt)}</span>
                </p>
                <p className="mt-0.5 whitespace-pre-wrap text-sm leading-relaxed">{opinion.body}</p>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  // 最近发言：这个人说过的话全文（讨论意见、报到、回话、结论），
  // 最近发言列表；新发言到达时头顶气泡冒一次。意见/结论点进去看讨论记录。
  function recentSpeechesSection(authorName: string, color: string) {
    const items = speechItems.filter((item) => item.authorName === authorName).slice(0, 5);
    return (
      <div className="mt-5">
        <h4 className="px-1 font-black">最近发言</h4>
        {items.length === 0 ? (
          <p className="mt-2 rounded-2xl bg-[var(--surface-alt)]/70 px-3.5 py-2.5 text-sm text-[var(--dim)]">
            还没有发言记录。开会提的意见、报到和回话都会记在这里，新发言到达时在他头顶气泡冒一次。
          </p>
        ) : (
          <div className="mt-2 space-y-2">
            {items.map((item) => {
              const inner = (
                <>
                  <p className="flex flex-wrap items-center gap-1.5 text-xs leading-tight">
                    <span
                      className="rounded-full px-2 py-0.5 font-black text-white"
                      style={{ backgroundColor: color }}
                    >
                      {item.kindLabel}
                    </span>
                    {item.taskTitle && (
                      <span className="font-semibold text-[var(--dim)]">「{item.taskTitle}」</span>
                    )}
                    <span className="text-[var(--dim)]">
                      {formatTime(new Date(item.at).toISOString())}
                    </span>
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-left text-sm leading-relaxed">
                    {item.body}
                  </p>
                </>
              );
              const task =
                item.taskId != null ? tasks.find((t) => t.id === item.taskId) : undefined;
              return task ? (
                <button
                  key={item.key}
                  type="button"
                  aria-label={`看「${task.title}」的讨论记录全文`}
                  className="block w-full rounded-2xl bg-[var(--surface-alt)]/70 px-3.5 py-2.5 transition-transform active:scale-[0.99]"
                  onClick={() => openTaskDetail(task)}
                >
                  {inner}
                </button>
              ) : (
                <div
                  key={item.key}
                  className="rounded-2xl bg-[var(--surface-alt)]/70 px-3.5 py-2.5"
                >
                  {inner}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // 结论方案：讨论定下来的方案，老板照这个开发。超时定的结论标注
  // 「超时定结论，缺席：谁」，缺席名单按讨论记录里没发言的人算。
  function conclusionBlock(task: Task) {
    if (!task.conclusion) return null;
    const timedOut = conclusionTimedOut(task);
    const absent = absentMembers(task);
    return (
      <div className="mt-3 rounded-2xl bg-[var(--primary-solid)]/12 px-3.5 py-3 ring-1 ring-[#3b82f6]/40">
        <div className="flex items-start gap-2.5">
          <span className="shrink-0 rounded-full bg-[var(--primary-solid)] px-2 py-0.5 text-xs font-black text-white">
            {task.status === "discussing" && !task.conclusionAt ? "上一轮结论（历史）" : "结论方案"}
          </span>
          <span className="min-w-0 flex-1 whitespace-pre-wrap text-sm leading-relaxed">{task.conclusion}</span>
        </div>
        {timedOut && (
          <p className="mt-2 inline-block rounded-full bg-[var(--danger-solid)] px-2.5 py-0.5 text-xs font-black text-white">
            超时定结论，缺席：{absent.length > 0 ? absent.map((m) => m.name).join("、") : "无"}
          </p>
        )}
      </div>
    );
  }

  // 会议结果区：汇总讨论记录生成结论。没结论时显示已收到几条意见、
  // 谁未发言，并给出「汇总意见生成结论」入口（草稿可编辑、不能为空）；
  // 有结论时结论方案就在上面，这里只补一句结果状态。
  function meetingResult(task: Task) {
    if (task.status === "done") return null;
    const spoke = spokeMembers(task);
    const absent = absentMembers(task);
    const expired = task.status === "discussing" && discussionInfo(task, nowMs).expired;
    if (task.conclusion && task.status !== "discussing") {
      return (
        <p className="mt-2 px-1 text-xs font-semibold text-[var(--dim)]">
          会议结果：已生成结论（{spoke.length}/{members.length} 人发言
          {absent.length > 0 ? `，未发言：${absent.map((m) => m.name).join("、")}` : "，全员发言"}）
          {task.status === "concluded" && !readOnly ? "，点「一键认领开发」开干。" : "。"}
        </p>
      );
    }
    if (task.status !== "discussing") return null;
    return (
      <div className="mt-3 rounded-2xl bg-[var(--surface)]/70 px-3.5 py-3 ring-1 ring-[var(--border)]">
        <p className="text-sm font-black">会议结果</p>
        <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
          {currentOpinions(task).length === 0
            ? "本轮还没有意见，结论未生成。"
            : `本轮已汇总 ${currentOpinions(task).length} 条意见（${spoke.map((m) => m.name).join("、")}），结论未生成。`}
          {absent.length > 0 ? `未发言：${absent.map((m) => m.name).join("、")}。` : "全员已发言。"}
          {expired
            ? readOnly
              ? "讨论已超时，老板可直接定结论，会标注缺席名单。"
              : "讨论已超时，你可直接定结论，会标注「超时定结论，缺席：谁」。"
            : "结论不能为空，汇总后改一改再定。"}
        </p>
        {canParticipate && (
          <button
            type="button"
            aria-label={`汇总任务「${task.title}」的意见生成结论`}
            aria-expanded={conclusionTaskId === task.id}
            className={`mt-2.5 w-full rounded-full px-4 py-2.5 text-sm font-black text-white shadow-lg transition-transform active:scale-95 ${
              expired && !readOnly ? "bg-[var(--danger-solid)]" : "bg-[var(--warning-solid)]"
            }`}
            onClick={() => handleGenerateConclusion(task)}
          >
            {expired && !readOnly ? "超时了，汇总已有意见生成结论" : "汇总意见生成结论"}
          </button>
        )}
      </div>
    );
  }

  // 提意见：员工按身份记自己名下；老板先点头像选是谁的意见。
  function opinionBox(task: Task) {
    if (opinionTaskId !== task.id) return null;
    return (
      <form
        className="pop-in mt-3 rounded-2xl bg-[var(--surface)]/80 px-3 py-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          submitOpinionFor(task);
        }}
      >
        {!readOnly && (
          <>
            <p className="text-xs font-semibold text-[var(--dim)]">记谁的意见？点头像选</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                aria-label="记老板安静自己的意见"
                aria-pressed={opinionAuthorId === 0}
                className={`flex items-center gap-1.5 rounded-full py-1 pl-1 pr-3 text-sm font-bold transition-transform active:scale-95 ${
                  opinionAuthorId === 0 ? "bg-[var(--danger-solid)] text-white" : "bg-[var(--surface-alt)]"
                }`}
                onClick={() => setOpinionAuthorId(0)}
              >
                <img loading="lazy" decoding="async"
                  src={BOSS_AVATAR.url} onError={onAvatarError}
                  alt=""
                  className="h-7 w-7 rounded-full object-cover"
                  style={{ objectPosition: BOSS_AVATAR.objPos, boxShadow: "0 0 0 1.5px #ffffff" }}
                />
                老板安静
              </button>
              {members.map((member) => {
                const avatar = avatarForMember(member.name);
                const selected = opinionAuthorId === member.id;
                return (
                  <button
                    key={member.id}
                    type="button"
                    aria-label={`转述 ${member.name}（${member.role}）的意见`}
                    aria-pressed={selected}
                    className="flex items-center gap-1.5 rounded-full py-1 pl-1 pr-3 text-sm font-semibold text-white transition-transform active:scale-95"
                    style={{ backgroundColor: selected ? "var(--accent)" : "var(--surface-alt)", color: selected ? "var(--on-accent)" : "var(--text)" }}
                    onClick={() => setOpinionAuthorId(member.id)}
                  >
                    {avatar ? (
                      <img loading="lazy" decoding="async"
                        src={avatar.url} onError={onAvatarError}
                        alt=""
                        className="h-7 w-7 rounded-full object-cover"
                        style={{ objectPosition: avatar.objPos, boxShadow: `0 0 0 1.5px ${member.color}` }}
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white"
                        style={{ backgroundColor: member.color }}
                      >
                        {member.name.slice(0, 1)}
                      </span>
                    )}
                    {member.name}
                  </button>
                );
              })}
            </div>
          </>
        )}
        {readOnly && viewerMember && (
          <p className="text-xs font-semibold text-[var(--dim)]">
            以{viewerMember.name}的名义提意见
          </p>
        )}
        <div className="mt-2.5 flex gap-2">
          <input
            {...FIELDS.addOpinion.body}
            aria-label={`对任务「${task.title}」的讨论意见`}
            autoFocus
            className={`${inputCls} min-w-0 flex-1 rounded-full`}
            value={opinionText}
            onChange={(e) => setOpinionText(e.target.value)}
            placeholder="按你的岗位说说看法"
          />
          <button
            type="submit"
            disabled={addOpinion.isPending}
            className="shrink-0 rounded-full bg-[var(--primary-solid)] px-5 font-semibold text-white shadow-lg disabled:opacity-50"
          >
            {addOpinion.isPending ? "发…" : "发表"}
          </button>
        </div>
        {opinionError && (
          <p role="alert" className="mt-1.5 px-1 text-xs font-semibold text-[var(--coral)]">
            {opinionError}
          </p>
        )}
      </form>
    );
  }

  // 定结论：把讨论出的方案记下来交给老板。
  function conclusionBox(task: Task) {
    if (conclusionTaskId !== task.id) return null;
    return (
      <form
        className="pop-in mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          submitConclusionFor(task);
        }}
      >
        <label className={labelCls} htmlFor={`conclusion-${task.id}`}>
          结论方案（定下来交给老板开发）
        </label>
        <p className="mb-2 px-0.5 text-xs leading-relaxed text-[var(--dim)]">
          {currentOpinions(task).length === 0
            ? "本轮还没人提意见也能定——老板先定方案推进，不等任何人。"
            : `本轮已有 ${currentOpinions(task).length} 条意见（${spokeMembers(task).length}/${members.length} 人），意见不齐也能按已有意见定，不等齐四个人。`}
        </p>
        <textarea
          {...FIELDS.setConclusion.conclusion}
          id={`conclusion-${task.id}`}
          aria-label={`任务「${task.title}」的结论方案`}
          autoFocus
          rows={3}
          className={`${inputCls} rounded-2xl`}
          value={conclusionText}
          onChange={(e) => setConclusionText(e.target.value)}
          placeholder="讨论结论：怎么做、做到什么程度、注意什么"
        />
        {conclusionError && (
          <p role="alert" className="mt-1.5 px-1 text-xs font-semibold text-[var(--coral)]">
            {conclusionError}
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={setConclusion.isPending}
            className="rounded-full bg-[var(--warning-solid)] px-5 py-2.5 text-sm font-bold text-white shadow-lg transition-transform active:scale-95 disabled:opacity-50"
          >
            {setConclusion.isPending ? "定…" : "定结论，交给老板"}
          </button>
          <button
              type="button"
              aria-label={`把任务「${task.title}」已有意见拼成结论草稿`}
              className="rounded-full bg-[var(--surface-alt)] px-4 py-2.5 text-sm font-bold transition-transform active:scale-95"
              onClick={() => setConclusionText(conclusionDraft(task))}
            >
            按已有意见填草稿
          </button>
        </div>
      </form>
    );
  }

  // 交汇报：老板开发完只填一句话结果，回车或点「交」即完成。
  function reportBox(task: Task) {
    if (reportingTaskId !== task.id) return null;
    return (
      <form
        className="pop-in mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          submitReportFor(task);
        }}
      >
        <div className="flex gap-2">
          <input
            {...FIELDS.submitReport.report}
            aria-label={`任务「${task.title}」的汇报`}
            autoFocus
            className={`${inputCls} min-w-0 flex-1 rounded-full`}
            value={reportText}
            onChange={(e) => setReportText(e.target.value)}
            placeholder="一句话结果：做成了什么"
          />
          <button
            type="submit"
            disabled={submitReport.isPending}
            className="shrink-0 rounded-full bg-[var(--mint)] px-5 font-semibold text-white shadow-lg disabled:opacity-50"
          >
            {submitReport.isPending ? "交…" : "交"}
          </button>
        </div>
        {reportError && (
          <p role="alert" className="mt-1.5 px-1 text-xs font-semibold text-[var(--coral)]">
            {reportError}
          </p>
        )}
      </form>
    );
  }

  // The action buttons on a task card / in its detail, by stage:
  // 讨论中提意见+定结论（大按钮、整行，员工入口要明显），已出结论老板
  // 一键认领开发，老板开发中交汇报。讨论超时后老板的定结论按钮变珊瑚
  // 色提醒：不等齐四个人，按已有意见定。
  function taskActions(task: Task) {
    if (task.status === "discussing") {
      if (!canParticipate) return <span className="text-sm text-[var(--dim)]">全员开会讨论中</span>;
      const expired = discussionInfo(task, nowMs).expired;
      return (
        <span className="flex w-full gap-2">
          <button
            type="button"
            aria-label={`对任务「${task.title}」提意见`}
            aria-expanded={opinionTaskId === task.id}
            className={`flex-1 rounded-full px-4 py-2.5 text-base font-black shadow-lg transition-transform active:scale-95 ${
              expired && !readOnly
                ? "bg-[var(--surface)] text-[var(--link)] ring-2 ring-[#3b82f6]/60"
                : "bg-[var(--primary-solid)] text-white"
            }`}
            onClick={() => handleOpinionTap(task)}
          >
            {readOnly ? "我来提意见" : "提意见"}
          </button>
          <button
            type="button"
            aria-label={`给任务「${task.title}」定结论方案`}
            aria-expanded={conclusionTaskId === task.id}
            className={`flex-1 rounded-full px-4 py-2.5 text-base font-black text-white shadow-lg transition-transform active:scale-95 ${
              expired && !readOnly ? "animate-pulse bg-[var(--danger-solid)]" : "bg-[var(--warning-solid)]"
            }`}
            onClick={() => handleConclusionTap(task)}
          >
            {expired && !readOnly ? "超时了，定结论开干" : readOnly ? "定结论" : "随时定结论"}
          </button>
        </span>
      );
    }
    if (task.status === "concluded") {
      if (readOnly) return <span className="text-sm font-semibold text-[var(--warning-ink)]">已交老板，等老板认领开发</span>;
      return (
        <span className="flex w-full gap-2">
          <button
            type="button"
            aria-label={`老板安静认领开发任务「${task.title}」`}
            disabled={bossClaimTask.isPending}
            className="flex-1 rounded-full bg-[var(--danger-solid)] px-4 py-2.5 text-base font-black text-white shadow-lg transition-transform active:scale-95 disabled:opacity-50"
            onClick={() => bossClaimTask.mutate({ id: task.id })}
          >
            一键认领开发
          </button>
          <button
            type="button"
            aria-label={`修改任务「${task.title}」的结论方案`}
            aria-expanded={conclusionTaskId === task.id}
            className="shrink-0 rounded-full bg-[var(--surface-alt)] px-4 py-2.5 text-sm font-bold transition-transform active:scale-95"
            onClick={() => handleConclusionTap(task)}
          >
            改方案
          </button>
        </span>
      );
    }
    if (task.status === "boss_doing") {
      if (readOnly) return <span className="text-sm font-semibold text-[var(--coral)]">老板开发中</span>;
      return (
        <button
          type="button"
          aria-label={`给任务「${task.title}」交汇报`}
          className="w-full rounded-full bg-[var(--mint)] px-5 py-2.5 text-base font-black text-white shadow-lg transition-transform active:scale-95"
          onClick={() => handleReportTap(task)}
        >
          交汇报
        </button>
      );
    }
    return null;
  }

  function renderDrawerBody() {
    if (!drawer || !data) return null;

    if (drawer.kind === "autonomy") return !readOnly&&viewer?.you.owner===true?<AutonomyPanel autonomy={autonomy}/>:null;
    if (drawer.kind === "music") {
      // No readOnly gate here: listening is for everyone.
      return <MusicDrawer player={player} />;
    }

    if (drawer.kind === "portal") {
      // 传送门书架：办公室整合的其他空间入口，仅老板能进。点入口卡
      // 尽量直接跳转到对应空间（同级相对路径），卡上写清名字和
      // slug，跳不过去也能在空间列表里按名字找到。共享员工只看到
      // 上锁提示，清单由服务端按老板身份下发。
      if (readOnly) {
        return (
          <p className="rounded-3xl bg-[var(--surface-alt)]/70 px-4 py-5 text-center text-sm leading-relaxed text-[var(--dim)]">
            传送门通往老板安静的其他空间，只有老板能进。员工在办公室里开会提意见就好。
          </p>
        );
      }
      if (portalSpaces.isPending) {
        return <p className="py-6 text-center text-[var(--dim)]">传送门开启中……</p>;
      }
      if (portalSpaces.isError || !portalSpaces.data) {
        return (
          <div className="py-6 text-center">
            <p className="text-[var(--dim)]">传送门没打开，再试一次。</p>
            <button
              type="button"
              className={`${primaryBtn} mt-3 rounded-full shadow-lg`}
              onClick={() => portalSpaces.refetch()}
            >
              重新开启
            </button>
          </div>
        );
      }
      return (
        <div>
          <p className="text-sm leading-relaxed text-[var(--dim)]">
            书架后面是传送门，通往主人的其他空间。点一张入口卡就过去；回来时在空间列表打开「Y2 事务所」。
          </p>
          <div className="mt-3 space-y-2.5">
            {portalSpaces.data.spaces.map((space) => (
              <a
                key={space.slug}
                href={`../${space.slug}/`}
                aria-label={`打开空间「${space.name}」`}
                className="flex items-center gap-3 rounded-3xl bg-[var(--surface-alt)]/70 p-4 ring-1 ring-[var(--border)] transition-transform active:scale-[0.98]"
              >
                <span
                  aria-hidden="true"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-xl font-black text-white shadow-lg"
                  style={{ backgroundColor: space.color }}
                >
                  {space.glyph}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-black leading-tight">{space.name}</span>
                  <span className="mt-0.5 block text-sm leading-snug text-[var(--dim)]">{space.desc}</span>
                  <span className="mt-1 block text-xs font-medium text-[var(--dim)]">{space.slug}</span>
                </span>
                <span aria-hidden="true" className="shrink-0 text-lg font-black text-[var(--dim)]">
                  ›
                </span>
              </a>
            ))}
          </div>
        </div>
      );
    }

    if (drawer.kind === "announcements") {
      return (
        <div>
          {!readOnly && (
            <form onSubmit={submitAnnouncement} className="rounded-3xl bg-[var(--sunny)] p-4 text-[var(--text)]">
              <label className="mb-1 block text-sm font-semibold" htmlFor="drawer-ann-title">
                发一条公告
              </label>
              <input
                {...FIELDS.createAnnouncement.title}
                id="drawer-ann-title"
                className="w-full rounded-xl border border-[var(--control-border)] bg-[var(--input)] px-3 py-2 text-base text-[var(--text)] outline-none"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="比如：周五下午茶，老板请客"
              />
              <textarea
                {...FIELDS.createAnnouncement.body}
                aria-label="公告内容"
                className="mt-2 w-full rounded-xl border border-[var(--control-border)] bg-[var(--input)] px-3 py-2 text-base text-[var(--text)] outline-none"
                rows={2}
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder="公告内容（可不填）"
              />
              {annError && (
                <p role="alert" className="pop-in mt-2 inline-block rounded-full bg-[var(--danger-solid)] px-3 py-1 text-xs font-semibold text-white shadow-lg">
                  {annError}
                </p>
              )}
              <div className="mt-3 flex items-center justify-between gap-3">
                <label className="flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    className="h-5 w-5"
                    checked={annPinned}
                    onChange={(e) => setAnnPinned(e.target.checked)}
                  />
                  置顶
                </label>
                <button
                  type="submit"
                  className="rounded-full bg-[#14424d] px-5 py-2 font-semibold text-white shadow-lg disabled:opacity-50"
                  disabled={createAnnouncement.isPending}
                >
                  {createAnnouncement.isPending ? "张贴中……" : "贴上公告栏"}
                </button>
              </div>
            </form>
          )}
          {data.announcements.length === 0 ? (
            <p className="py-6 text-center text-[var(--dim)]">公告栏还空着，老板还没发话。</p>
          ) : (
            <ul className="mt-4 space-y-3 rounded-3xl bg-[#343a38] p-3">
              {data.announcements.map((ann) => (
                <li key={ann.id} className="relative mt-1.5 rounded-2xl bg-[var(--surface)] p-4 text-[var(--text)]">
                  <span aria-hidden="true" className="absolute -top-1.5 left-6 h-2.5 w-10 rounded-full bg-[#b08d3e] shadow" />
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold">
                      {ann.pinned && (
                        <span className="mr-2 rounded-full bg-[var(--sunny)] px-2 py-0.5 text-xs font-bold text-[var(--text)]">
                          置顶
                        </span>
                      )}
                      {ann.title}
                    </p>
                    <span className="shrink-0 text-xs text-[var(--dim)]">{formatTime(ann.createdAt)}</span>
                  </div>
                  {ann.body && <p className="mt-1.5 text-sm leading-relaxed">{ann.body}</p>}
                  {!readOnly && (
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        className={ghostBtn}
                        aria-label={`${ann.pinned ? "取消置顶" : "置顶"}公告 ${ann.title}`}
                        onClick={() => togglePin.mutate({ id: ann.id, pinned: !ann.pinned })}
                      >
                        {ann.pinned ? "取消置顶" : "置顶"}
                      </button>
                      <button
                        type="button"
                        className={ghostBtn}
                        aria-label={`撤下公告 ${ann.title}`}
                        onClick={() =>
                          setConfirmDelete({ kind: "announcement", id: ann.id, label: `公告「${ann.title}」` })
                        }
                      >
                        撤下
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <h3 className="mt-6 px-1 text-base font-black">办公室动态</h3>
          {data.activity.length === 0 ? (
            <p className="mt-2 px-1 text-sm text-[var(--dim)]">办公室静悄悄的，还没什么动静。</p>
          ) : (
            <ol className="mt-2 rounded-3xl bg-[var(--surface-alt)]/60 px-4 py-1">
              {data.activity.map((item) => (
                <li
                  key={item.id}
                  className="flex gap-3 border-b border-[var(--border)] py-3 last:border-b-0"
                >
                  <span
                    aria-hidden="true"
                    className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--mint)]"
                  />
                  <div className="min-w-0">
                    <p className="text-sm leading-relaxed">{item.text}</p>
                    <p className="text-xs text-[var(--dim)]">{formatTime(item.createdAt)}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-4 px-1 text-sm leading-relaxed text-[var(--dim)]">
            小提示：新任务先开会讨论，限时 10 分钟，员工按岗位提意见，结论方案交给老板，老板一键认领开发；超时不等齐四个人，老板按已有意见定结论。办公室是5个固定位加2个流动位：Gemini驻评审长桌视觉工作台，大宝驻咖啡角和沙发智囊角；任务板分待办/进行中/待验收，评审白板分当前问题/正在试/已验证。讨论时小人围到评审长桌旁，谁忙谁回自己驻点干活（老板开发中锁定工位不巡逻），走动沿右侧外缘和横向过道绕着桌子走。点传送门书架可以去其他空间。
          </p>
        </div>
      );
    }

    if (drawer.kind === "tasks") {
      return (
        <div>
          {/* Freshness line: when the task data last landed, plus a
              manual refresh — a stale board must never look current. */}
          <div className="mb-3 flex items-center justify-between gap-2 px-1">
            <p role="status" className="text-xs font-medium text-[var(--dim)]">
              {office.isFetching
                ? "正在刷新任务…"
                : office.isError
                  ? `刷新失败，下面是 ${formatClock(office.dataUpdatedAt)} 的数据`
                  : `任务数据更新于 ${formatClock(office.dataUpdatedAt)}`}
            </p>
            <button
              type="button"
              aria-label="刷新任务数据"
              className={`${ghostBtn} shrink-0 rounded-full`}
              disabled={office.isFetching}
              onClick={() => void office.refetch()}
            >
              {office.isFetching ? "刷新中…" : "↻ 刷新"}
            </button>
          </div>
          {!readOnly ? (
            <form onSubmit={submitTask}>
              <div className="flex gap-2">
                <input
                  {...FIELDS.createTask.title}
                  aria-label="发个新任务，先开会讨论"
                  className={`${inputCls} min-w-0 flex-1 rounded-full px-4 py-2.5 shadow-sm`}
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="发个新任务，一句话就行，先开会讨论 10 分钟"
                />
                <button
                  type="submit"
                  disabled={saveTask.isPending}
                  className="shrink-0 rounded-full bg-[var(--accent)] px-5 font-bold text-[var(--on-accent)] shadow-lg transition-transform active:scale-95 disabled:opacity-50"
                >
                  {saveTask.isPending ? "发…" : "开会"}
                </button>
              </div>
              {taskError && (
                <p role="alert" className="mt-1.5 px-1 text-xs font-semibold text-[var(--coral)]">
                  {taskError}
                </p>
              )}
              <button
                type="button"
                aria-expanded={taskOptionsOpen}
                className="mt-1 px-1 text-xs font-medium text-[var(--dim)]"
                onClick={() => setTaskOptionsOpen(!taskOptionsOpen)}
              >
                {taskOptionsOpen ? "收起选项 ▴" : "紧急程度 / 截止 / 说明 ▾"}
              </button>
              {taskOptionsOpen && (
                <div className="pop-in mt-2 grid gap-3 rounded-3xl bg-[var(--surface-alt)]/80 p-4 sm:grid-cols-2">
                  <div>
                    <label className={labelCls} htmlFor="task-priority">
                      紧急程度
                    </label>
                    <select
                      id="task-priority"
                      className={inputCls}
                      value={taskPriority}
                      onChange={(e) => setTaskPriority(e.target.value as Priority)}
                    >
                      {(Object.keys(PRIORITY_LABEL) as Priority[]).map((p) => (
                        <option key={p} value={p}>
                          {PRIORITY_LABEL[p]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="task-due">
                      截止日期（可不填）
                    </label>
                    <input
                      id="task-due"
                      type="date"
                      className={inputCls}
                      value={taskDue}
                      onChange={(e) => setTaskDue(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelCls} htmlFor="task-desc">
                      补充说明（可不填）
                    </label>
                    <input
                      {...FIELDS.createTask.description}
                      id="task-desc"
                      className={inputCls}
                      value={taskDesc}
                      onChange={(e) => setTaskDesc(e.target.value)}
                      placeholder="交代清楚，免得会上瞎猜"
                    />
                  </div>
                </div>
              )}
            </form>
          ) : (
            <p className="px-1 text-sm text-[var(--dim)]">
              {expiredDiscussing.length > 0
                ? `有 ${expiredDiscussing.length} 个任务讨论已超时，老板会按已有意见定结论开发，不等齐四个人；有补充现在点「我来提意见」还来得及。`
                : stats.discussing > 0
                  ? `有 ${stats.discussing} 个任务开会讨论中（限时 10 分钟，看卡上倒计时），按你的岗位点醒目的「我来提意见」，讨论定了点「定结论」把方案交给老板。`
                  : stats.concluded > 0
                    ? "结论方案已交给老板，等老板认领开发。"
                    : "暂时没有讨论中的任务。"}
            </p>
          )}

          {attentionCount > 0 && (
            <div
              role="status"
              className={`mt-4 flex items-start gap-2.5 rounded-3xl px-4 py-3 ring-1 ${
                stats.concluded > 0 || expiredDiscussing.length > 0
                  ? "bg-[var(--danger-solid)]/15 ring-[var(--coral)]/50"
                  : "bg-[var(--primary-solid)]/12 ring-[#3b82f6]/40"
              }`}
            >
              <span
                aria-hidden="true"
                className={`mt-1.5 h-2.5 w-2.5 shrink-0 animate-pulse rounded-full ${
                  stats.concluded > 0 || expiredDiscussing.length > 0 ? "bg-[var(--danger-solid)]" : "bg-[var(--primary-solid)]"
                }`}
              />
              <p className="min-w-0 flex-1 text-sm leading-relaxed">
                <span className="font-black">
                  {stats.concluded > 0
                    ? `${stats.concluded} 个任务已出结论，等老板认领开发`
                    : expiredDiscussing.length > 0
                      ? `${expiredDiscussing.length} 个任务讨论已超时，不等齐了`
                      : `${stats.discussing} 个任务开会讨论中（限时 10 分钟）`}
                </span>
                <span className="block text-[var(--dim)]">
                  {stats.concluded > 0 && !readOnly
                    ? "方案在任务卡上，点「一键认领开发」就开干。"
                    : expiredDiscussing.length > 0 && !readOnly
                      ? "按已有意见点「超时了，定结论开干」，定完一键认领开发，不等齐四个人。"
                      : expiredDiscussing.length > 0
                        ? "老板会按已有意见定结论开发；有补充现在提还来得及。"
                        : "员工 10 分钟内按岗位提意见，超时老板按已有意见定结论开发，不等齐。"}
                </span>
              </p>
            </div>
          )}

          {/* 任务板三列（Gemini 结论）：待办 / 进行中 / 待验收，
              深灰底 + 米白卡片 + 黄铜夹，和办公室里的任务板一套。 */}
          <div className="mt-4 grid grid-cols-3 gap-2 rounded-3xl bg-[#343a38] p-3">
            {(
              [
                { label: "待办", count: stats.discussing + stats.concluded, sub: `讨论中 ${stats.discussing} · 已出结论 ${stats.concluded}` },
                { label: "进行中", count: stats.bossDoing, sub: "老板开发中" },
                { label: "待验收", count: stats.done, sub: "已交汇报，等主人验收" },
              ] as const
            ).map((col) => (
              <div key={col.label} className="relative rounded-2xl bg-[var(--surface)] px-3 pb-2.5 pt-3 text-center text-[var(--text)]">
                <span aria-hidden="true" className="absolute -top-1.5 left-1/2 h-2.5 w-8 -translate-x-1/2 rounded-full bg-[#b08d3e] shadow" />
                <p className="text-xs font-black tracking-wide text-[var(--dim)]">{col.label}</p>
                <p className="text-2xl font-black leading-tight tabular-nums">{col.count}</p>
                <p className="text-[11px] leading-snug text-[var(--dim)]">{col.sub}</p>
              </div>
            ))}
          </div>

          {sortedTasks.length === 0 ? (
            <p className="py-8 text-center text-[var(--dim)]">
              {readOnly
                ? "任务板还空着，老板还没发新任务。"
                : "任务板还空着。在上面一句话发个新任务，全员先开会讨论。"}
            </p>
          ) : (
            <ul className="mt-2 space-y-2.5">
              {sortedTasks.map((task) => {
                const overdue = isOverdue(task);
                return (
                  <li
                    key={task.id}
                    className={`relative mt-1.5 rounded-3xl bg-[var(--surface-alt)]/70 p-4 ${
                      task.status === "concluded"
                        ? "ring-2 ring-[var(--coral)]/70"
                        : task.status === "discussing"
                          ? "ring-2 ring-[#3b82f6]/60"
                          : ""
                    }`}
                  >
                    <span aria-hidden="true" className="absolute -top-1.5 left-6 h-2.5 w-10 rounded-full bg-[#b08d3e] shadow" />
                    {!readOnly && (
                      <button
                        type="button"
                        aria-label={`删除任务 ${task.title}`}
                        className="absolute right-2.5 top-2.5 flex h-7 w-7 min-h-0 items-center justify-center rounded-full text-sm font-bold leading-none text-[var(--dim)] transition-transform active:scale-90"
                        onClick={() =>
                          setConfirmDelete({
                            kind: "task",
                            id: task.id,
                            label: `任务「${task.title}」`,
                          })
                        }
                      >
                        ×
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`打开任务详情「${task.title}」`}
                      className={`min-h-0 pr-6 text-left font-bold leading-snug ${
                        task.status === "done" ? "text-[var(--dim)] line-through" : ""
                      }`}
                      onClick={() => openTaskDetail(task)}
                    >
                      {task.title}
                    </button>
                    {task.description && (
                      <p className="mt-1 text-sm text-[var(--dim)]">{task.description}</p>
                    )}
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm text-[var(--dim)]">
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-bold text-white"
                        style={{ backgroundColor: TASK_STATUS_COLOR[task.status] }}
                      >
                        {(task.status === "discussing" || task.status === "concluded") && (
                          <span aria-hidden="true" className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
                        )}
                        {TASK_STATUS_LABEL[task.status]}
                      </span>
                      {task.status !== "discussing" && task.opinions.length > 0 && (
                        <span>意见 {task.opinions.length} 条</span>
                      )}
                      {(task.priority === "high" || task.priority === "urgent") &&
                        task.status !== "done" && (
                          <span
                            className="rounded-full px-2 py-0.5 text-xs font-semibold text-white"
                            style={{ backgroundColor: PRIORITY_COLOR[task.priority] }}
                          >
                            {PRIORITY_LABEL[task.priority]}
                          </span>
                        )}
                      {task.dueDate && task.status !== "done" && (
                        <span className={overdue ? "font-bold text-[var(--coral)]" : ""}>
                          截止 {task.dueDate}
                          {overdue ? "，已逾期！" : ""}
                        </span>
                      )}
                    </div>
                    {discussionMeter(task)}
                    {task.status !== "done" && <div className="mt-3">{taskActions(task)}</div>}
                    {(task.status === "discussing" || task.opinions.length > 0) && (
                      <>
                        <h4 className="mt-4 px-1 text-sm font-black">讨论记录</h4>
                        {opinionsList(task, 3)}
                      </>
                    )}
                    {conclusionBlock(task)}
                    {meetingResult(task)}
                    {task.status === "done" && (
                      <div className="mt-3 flex items-start gap-2.5 rounded-2xl bg-[var(--sunny)]/35 px-3.5 py-3 ring-1 ring-[var(--sunny)]/60">
                        <span className="shrink-0 rounded-full bg-[var(--sunny)] px-2 py-0.5 text-xs font-black text-[var(--text)]">
                          汇报
                        </span>
                        <span className="min-w-0 flex-1 text-sm leading-relaxed">
                          {task.report || <span className="text-[var(--dim)]">暂无汇报。</span>}
                          {task.completedAt && (
                            <span className="mt-0.5 block text-xs text-[var(--dim)]">
                              {formatTime(task.completedAt)} 完成
                            </span>
                          )}
                        </span>
                      </div>
                    )}
                    {opinionBox(task)}
                    {conclusionBox(task)}
                    {reportBox(task)}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      );
    }

    if (drawer.kind === "team") {
      return (
        <div>
          <div className="flex items-center gap-3 rounded-3xl bg-[var(--danger-solid)] px-4 py-3 text-white shadow-lg">
            <span className="block h-12 w-12 shrink-0 overflow-hidden rounded-full border-[3px] border-white bg-white">
              <img loading="lazy" decoding="async"
                src={BOSS_AVATAR.url} onError={onAvatarError}
                alt="老板安静的头像"
                className="h-full w-full object-cover"
                style={{ objectPosition: BOSS_AVATAR.objPos }}
              />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-black leading-tight">老板 · 安静</p>
              <p className="text-xs leading-snug opacity-90">
                {doingTitles[0]
                  ? `正在开发：${doingTitles[0]}`
                  : stats.concluded > 0
                    ? `有 ${stats.concluded} 个任务已出结论，等我认领开发。`
                    : stats.discussing > 0
                      ? `有 ${stats.discussing} 个任务开会讨论中，等结论方案。`
                      : "都坐好，好好干活，主人放心，我盯着他们。"}
              </p>
            </div>
            <dl className="flex shrink-0 gap-2.5 text-center">
              <div>
                <dt className="text-[11px] opacity-80">成员</dt>
                <dd className="text-lg font-black leading-tight tabular-nums">{stats.members}</dd>
              </div>
              <div>
                <dt className="text-[11px] opacity-80">讨论中</dt>
                <dd className="text-lg font-black leading-tight tabular-nums">{stats.discussing}</dd>
              </div>
              <div>
                <dt className="text-[11px] opacity-80">开发中</dt>
                <dd className="text-lg font-black leading-tight tabular-nums">{stats.bossDoing}</dd>
              </div>
              <div>
                <dt className="text-[11px] opacity-80">已完成</dt>
                <dd className="text-lg font-black leading-tight tabular-nums">{stats.done}</dd>
              </div>
            </dl>
          </div>

          {recentSpeechesSection("老板安静", "#ff6b4a")}
          {!readOnly && (
            <SpeechRecorder authorMemberId={0} authorName="老板安静" onRecorded={showNotice} />
          )}

          <p className="mt-4 px-1 text-sm text-[var(--dim)]">
            {stats.members} 位成员 · {stats.meeting} 位开会中 · {stats.idle} 位空闲。点一位成员，可以看岗位、改状态、编辑资料。
          </p>
          {members.length === 0 ? (
            <p className="py-6 text-center text-[var(--dim)]">
              {readOnly
                ? "工位还空着，老板一个人在办公室里，等开张。"
                : "工位还空着。点下面「新增成员」，把打工人请进来。"}
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {members.map((member) =>
                memberRow(member, () => setDrawer({ kind: "member", id: member.id })),
              )}
            </div>
          )}

          {!readOnly && (
            <button
              type="button"
              className="mt-4 w-full rounded-full border-2 border-dashed border-[var(--border)] px-4 py-2.5 font-semibold"
              onClick={() =>
                memberFormOpen && editingMemberId == null ? setMemberFormOpen(false) : openAddMember()
              }
            >
              ＋ 新增成员（请新的 Muse 进办公室）
            </button>
          )}

          {!readOnly && memberFormOpen && (
            <form
              id="member-form"
              onSubmit={submitMember}
              className="mt-4 scroll-mt-3 rounded-3xl bg-[var(--surface-alt)]/80 p-4"
            >
              <h3 className="text-lg font-bold">
                {editingMemberId != null ? "编辑成员资料" : "新增成员"}
              </h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls} htmlFor="member-name">
                    Muse 的名字
                  </label>
                  <input
                    {...FIELDS.addMember.name}
                    id="member-name"
                    className={inputCls}
                    value={mName}
                    onChange={(e) => setMName(e.target.value)}
                    placeholder="比如：多啦A"
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="member-role">
                    岗位（老板封的，可改）
                  </label>
                  <input
                    {...FIELDS.addMember.role}
                    id="member-role"
                    className={inputCls}
                    value={mRole}
                    onChange={(e) => setMRole(e.target.value)}
                  />
                </div>
                {editingMemberId != null && (
                  <div>
                    <label className={labelCls} htmlFor="member-status">
                      在岗状态
                    </label>
                    <select
                      id="member-status"
                      className={inputCls}
                      value={mStatus}
                      onChange={(e) => setMStatus(e.target.value as MemberStatus)}
                    >
                      {(Object.keys(STATUS_LABEL) as MemberStatus[]).map((status) => (
                        <option key={status} value={status}>
                          {STATUS_LABEL[status]}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <span className={labelCls}>工位颜色</span>
                  <div className="flex flex-wrap gap-2">
                    {PALETTE.map((color) => (
                      <button
                        key={color}
                        type="button"
                        aria-label={`选择工位颜色 ${color}`}
                        aria-pressed={mColor === color}
                        className="h-10 w-10 rounded-full border-4"
                        style={{
                          backgroundColor: color,
                          borderColor: mColor === color ? "var(--text)" : "transparent",
                        }}
                        onClick={() => setMColor(color)}
                      />
                    ))}
                  </div>
                </div>
              </div>
              {memberError && (
                <p role="alert" className="pop-in mt-2 inline-block rounded-full bg-[var(--danger-solid)] px-3 py-1 text-xs font-semibold text-white shadow-lg">
                  {memberError}
                </p>
              )}
              <div className="mt-4 flex gap-2">
                <button type="submit" className={`${primaryBtn} rounded-full shadow-lg`} disabled={saveMember.isPending}>
                  {saveMember.isPending
                    ? "保存中……"
                    : editingMemberId != null
                      ? "保存修改"
                      : "请进办公室"}
                </button>
                <button
                  type="button"
                  className={`${ghostBtn} rounded-full`}
                  onClick={() => {
                    setMemberFormOpen(false);
                    setEditingMemberId(null);
                  }}
                >
                  取消
                </button>
              </div>
            </form>
          )}
        </div>
      );
    }

    if (drawer.kind === "meeting") {
      const inMeeting = members.filter((m) => m.status === "meeting");
      const discussingTasks = tasks.filter((t) => t.status === "discussing");
      return (
        <div>
          <p className="text-sm text-[var(--dim)]">
            {discussingTasks.length > 0
              ? `正在讨论 ${discussingTasks.length} 个任务（每个限时 10 分钟），四位按岗位提意见；超时不等齐，老板按已有意见定结论开发。`
              : inMeeting.length > 0
                ? `${inMeeting.map((m) => m.name).join("、")} 正在会议桌旁开会。`
                : "会议桌空着，还没人开会。新任务一发布，全员就来这里讨论。"}
          </p>
          {discussingTasks.length > 0 && (
            <div className="mt-3 space-y-3">
              {discussingTasks.map((task) => (
                <div
                  key={task.id}
                  className="rounded-3xl bg-[var(--surface-alt)]/70 p-4 ring-2 ring-[#3b82f6]/50"
                >
                  <button
                    type="button"
                    aria-label={`打开讨论中的任务「${task.title}」详情`}
                    className="min-h-0 text-left font-black leading-snug"
                    onClick={() => openTaskDetail(task)}
                  >
                    {task.title}
                  </button>
                  {discussionMeter(task)}
                  <div className="mt-3">{taskActions(task)}</div>
                  <h4 className="mt-4 px-1 text-sm font-black">讨论记录</h4>
                  {opinionsList(task)}
                  {conclusionBlock(task)}
                  {meetingResult(task)}
                  {opinionBox(task)}
                  {conclusionBox(task)}
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 space-y-2">
            {members.map((member) =>
              memberRow(member, () => setDrawer({ kind: "member", id: member.id })),
            )}
          </div>
          {!readOnly && (
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                className={`${primaryBtn} flex-1 rounded-full shadow-lg`}
                disabled={bulkStatus.isPending || members.length === 0}
                onClick={() =>
                  bulkStatus.mutate({
                    ids: members.map((m) => m.id),
                    status: "meeting",
                    message: "已集合",
                  })
                }
              >
                召集全员开会
              </button>
              <button
                type="button"
                className={`${ghostBtn} flex-1 rounded-full`}
                disabled={bulkStatus.isPending || inMeeting.length === 0}
                onClick={() =>
                  bulkStatus.mutate({
                    ids: inMeeting.map((m) => m.id),
                    status: "idle",
                    message: "已散会",
                  })
                }
              >
                散会
              </button>
            </div>
          )}
        </div>
      );
    }

    if (drawer.kind === "coffee" || drawer.kind === "sofa") {
      const resting = members.filter((m) => m.status === "slacking");
      const idle = members.filter((m) => m.status === "idle");
      return (
        <div>
          <p className="text-sm text-[var(--dim)]">
            {resting.length > 0
              ? `${resting.map((m) => m.name).join("、")} 正在${drawer.kind === "coffee" ? "咖啡角" : "沙发上"}休息充电。`
              : "没人在休息，大家都在岗位上。"}
          </p>
          <div className="mt-3 space-y-2">
            {members.map((member) =>
              memberRow(member, () => setDrawer({ kind: "member", id: member.id })),
            )}
          </div>
          {!readOnly && (
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                className={`${primaryBtn} flex-1 rounded-full shadow-lg`}
                disabled={bulkStatus.isPending || idle.length === 0}
                onClick={() =>
                  bulkStatus.mutate({
                    ids: idle.map((m) => m.id),
                    status: "slacking",
                    message: "开始休息",
                  })
                }
              >
                下午茶休息
              </button>
              <button
                type="button"
                className={`${ghostBtn} flex-1 rounded-full`}
                disabled={bulkStatus.isPending || resting.length === 0}
                onClick={() =>
                  bulkStatus.mutate({
                    ids: resting.map((m) => m.id),
                    status: "idle",
                    message: "休息结束",
                  })
                }
              >
                收心干活
              </button>
            </div>
          )}
        </div>
      );
    }

    if (drawer.kind === "taskDetail" && drawerTask) {
      const task = drawerTask;
      const related = data.activity.filter((item) => item.text.includes(task.title));
      return (
        <div>
          <button
            type="button"
            className={`${ghostBtn} rounded-full`}
            onClick={() => setDrawer({ kind: "tasks" })}
          >
            ‹ 回任务板
          </button>
          <h3
            className={`mt-3 text-xl font-black leading-snug ${
              task.status === "done" ? "text-[var(--dim)] line-through" : ""
            }`}
          >
            {task.title}
          </h3>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-[var(--dim)]">
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-bold text-white"
              style={{ backgroundColor: TASK_STATUS_COLOR[task.status] }}
            >
              {TASK_STATUS_LABEL[task.status]}
            </span>
            {task.status !== "discussing" && task.opinions.length > 0 && (
              <span>意见 {task.opinions.length} 条</span>
            )}
            {(task.priority === "high" || task.priority === "urgent") && (
              <span
                className="rounded-full px-2 py-0.5 text-xs font-semibold text-white"
                style={{ backgroundColor: PRIORITY_COLOR[task.priority] }}
              >
                {PRIORITY_LABEL[task.priority]}
              </span>
            )}
            {task.dueDate && <span>截止 {task.dueDate}</span>}
            <span>{formatTime(task.createdAt)} 发布</span>
            {task.completedAt && (
              <span className="font-semibold text-[var(--text)]">
                {formatTime(task.completedAt)} 完成
              </span>
            )}
          </p>
          {discussionMeter(task)}
          {task.description && (
            <p className="mt-3 rounded-2xl bg-[var(--surface-alt)]/70 px-3.5 py-2.5 text-sm leading-relaxed">
              {task.description}
            </p>
          )}

          <h4 className="mt-5 px-1 font-black">讨论记录</h4>
          {opinionsList(task)}
          {conclusionBlock(task)}
          {meetingResult(task)}

          {task.status === "done" ? (
            <div className="mt-4 flex items-start gap-2.5 rounded-3xl bg-[var(--sunny)]/35 px-4 py-3.5 ring-1 ring-[var(--sunny)]/60">
              <span className="shrink-0 rounded-full bg-[var(--sunny)] px-2 py-0.5 text-xs font-black text-[var(--text)]">
                汇报
              </span>
              <span className="min-w-0 flex-1 whitespace-pre-wrap text-sm leading-relaxed">
                {task.report || <span className="text-[var(--dim)]">暂无汇报。</span>}
              </span>
            </div>
          ) : (
            <>
              <div className="mt-4 flex items-center gap-3">{taskActions(task)}</div>
              {opinionBox(task)}
              {conclusionBox(task)}
              {reportBox(task)}
            </>
          )}

          {!readOnly && (
            <div className="mt-5 flex flex-wrap gap-2">
              {(task.status === "concluded" || task.status === "boss_doing" || task.status === "done") && (
                <button
                  type="button"
                  className={`${ghostBtn} rounded-full`}
                  onClick={() => setTaskStatus.mutate({ id: task.id, status: "discussing" })}
                >
                  {task.status === "done" ? "重新打开讨论" : "放回讨论"}
                </button>
              )}
              {task.status === "boss_doing" && (
                <button
                  type="button"
                  className={`${ghostBtn} rounded-full`}
                  onClick={() => setTaskStatus.mutate({ id: task.id, status: "concluded" })}
                >
                  先放一放
                </button>
              )}
              <button
                type="button"
                className={`${ghostBtn} rounded-full`}
                aria-label={`删除任务 ${task.title}`}
                onClick={() =>
                  setConfirmDelete({
                    kind: "task",
                    id: task.id,
                    label: `任务「${task.title}」`,
                  })
                }
              >
                删除任务
              </button>
            </div>
          )}

          <h4 className="mt-6 px-1 font-black">相关动态</h4>
          {related.length === 0 ? (
            <p className="mt-2 px-1 text-sm text-[var(--dim)]">还没有关于这个任务的动态。</p>
          ) : (
            <ol className="mt-2 rounded-3xl bg-[var(--surface-alt)]/60 px-4 py-1">
              {related.map((item) => (
                <li
                  key={item.id}
                  className="flex gap-3 border-b border-[var(--border)] py-3 last:border-b-0"
                >
                  <span
                    aria-hidden="true"
                    className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--mint)]"
                  />
                  <div className="min-w-0">
                    <p className="text-sm leading-relaxed">{item.text}</p>
                    <p className="text-xs text-[var(--dim)]">{formatTime(item.createdAt)}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      );
    }

    if (drawer.kind === "member" && drawerMember) {
      const member = drawerMember;
      const avatar = avatarForMember(member.name);
      const discussing = tasks.filter((t) => t.status === "discussing");
      const opinionCount = tasks.reduce(
        (sum, t) => sum + t.opinions.filter((o) => o.authorName === member.name).length,
        0,
      );
      return (
        <div>
          <div className="flex items-center gap-3">
            {avatar ? (
              <img loading="lazy" decoding="async"
                src={avatar.url} onError={onAvatarError}
                alt={`${member.name} 的头像`}
                className="h-14 w-14 shrink-0 rounded-2xl object-cover"
                style={{ objectPosition: avatar.objPos, boxShadow: `0 0 0 3px ${member.color}` }}
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-xl font-black text-white"
                style={{ backgroundColor: member.color }}
              >
                {member.name.slice(0, 1)}
              </span>
            )}
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-lg font-black leading-tight">
                {member.name}
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: STATUS_DOT[member.status] }}
                />
              </p>
              <p className="text-sm text-[var(--dim)]">
                {STATUS_LABEL[member.status]}
              </p>
            </div>
          </div>
          <p className="mt-3 rounded-2xl bg-[var(--surface-alt)]/70 px-3.5 py-2.5 text-sm">
            {discussing.length > 0 && member.status !== "offline" ? (
              <>
                <span className="text-[var(--dim)]">开会讨论中：</span>
                <span className="font-semibold">{discussing[0]?.title}</span>
                <span className="text-[var(--dim)]">
                  （{discussing[0] ? discussingAgeLabel(discussing[0], nowMs) : ""}），提意见，
                  {discussing[0] && spokeMembers(discussing[0]).some((m) => m.id === member.id)
                    ? "已经提过了。"
                    : "还没提，10 分钟内提，超时老板不等齐。"}
                </span>
              </>
            ) : (
              "新任务开会时提意见，结论方案交给老板开发。"
            )}
            <span className="ml-2 text-[var(--dim)]">已提意见 {opinionCount} 条</span>
          </p>

          {recentSpeechesSection(member.name, member.color)}
          {(!readOnly || viewerMemberId === member.id) && (
            <SpeechRecorder
              authorMemberId={member.id}
              authorName={member.name}
              onRecorded={showNotice}
            />
          )}

          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              className="rounded-full bg-[var(--primary-solid)] px-5 py-2 text-sm font-bold text-white shadow-lg transition-transform active:scale-95"
              onClick={() => setDrawer({ kind: "tasks" })}
            >
              去任务板提意见
            </button>
            {readOnly && <p className="text-sm text-[var(--dim)]">开发和状态管理归老板安静。</p>}
          </div>

          {!readOnly && (
            <div className="mt-4 flex items-center gap-2">
              <label className="text-sm font-medium text-[var(--dim)]" htmlFor="drawer-member-status">
                在岗状态
              </label>
              <select
                id="drawer-member-status"
                className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-sm"
                value={member.status}
                onChange={(e) =>
                  setMemberStatus.mutate({ id: member.id, status: e.target.value as MemberStatus })
                }
              >
                {(Object.keys(STATUS_LABEL) as MemberStatus[]).map((status) => (
                  <option key={status} value={status}>
                    {STATUS_LABEL[status]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={`${ghostBtn} shrink-0 rounded-full`}
                aria-label={`编辑 ${member.name} 的资料`}
                onClick={() => openEditMember(member)}
              >
                编辑资料
              </button>
              <button
                type="button"
                className={`${ghostBtn} shrink-0 rounded-full`}
                aria-label={`移除成员 ${member.name}`}
                onClick={() =>
                  setConfirmDelete({
                    kind: "member",
                    id: member.id,
                    label: `成员「${member.name}」`,
                  })
                }
              >
                移除
              </button>
            </div>
          )}
        </div>
      );
    }

    return null;
  }

  const newerBuild=data.buildTag>OFFICE_BUILD_TAG;
  const buildMismatch=data.buildTag===OFFICE_BUILD_TAG&&!!data.buildId&&data.buildId!==OFFICE_BUILD_ID;
  const versionStatus=office.isError?"unknown":newerBuild?"new":buildMismatch?"mismatch":
    data.buildTag===OFFICE_BUILD_TAG&&data.buildId===OFFICE_BUILD_ID?"latest":"unknown";
  const versionLabel=versionStatus==="latest"?"已是最新版本":versionStatus==="new"?"有新版本":
    versionStatus==="mismatch"?"客户端/服务端构建不一致":"未能确认当前是否为最新版本";

  return (
    <OneScreen maxWidth="none" className="bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor={officeTheme.theme==="dark"?"#232725":"#f2e5cc"} />
      <OneScreen.Fill>
        {/* ---------- 办公室全景: enter the room, look around, walk ---------- */}
        {/* OneScreen ends above the Muse app's own bottom bar; the
            scene stretches past it by exactly that bar's height so the
            office floor runs to the screen's bottom edge behind the
            bar, while the joystick, avatar pile and drawer sheet keep
            their clearance above it. */}
        <section
          aria-label="办公室"
          className="relative w-full"
          style={{
            height:
              "calc(100% + max(var(--bottom-padding, 0px), var(--twsa-safe-area-inset-bottom, 0px)))",
          }}
        >
          <div
            data-testid="office-build-version"
            data-version-status={versionStatus}
            className="absolute left-2 z-20"
            style={{top:"calc(max(var(--top-padding, 0px), var(--twsa-safe-area-inset-top, 0px)) + 4px)"}}
            title={"客户端 "+OFFICE_BUILD_TAG+" · "+OFFICE_BUILD_ID+(data.buildId?" · 服务端 "+data.buildTag+" · "+data.buildId:"")}
            onKeyDown={e=>{if(e.key==="Escape"&&versionOpen){e.stopPropagation();setVersionOpen(false);}}}
          >
            <button type="button" aria-label={"版本状态："+versionLabel} aria-expanded={versionOpen}
              aria-controls="office-version-details" onClick={()=>setVersionOpen(v=>!v)}
              className="grid h-11 w-11 place-items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
              <span aria-hidden="true" className={"h-3 w-3 rounded-full ring-2 ring-black/35 shadow-md "+
                (versionStatus==="latest"?"bg-emerald-400":versionStatus==="unknown"?"bg-slate-400":"bg-red-500")}/>
            </button>
            {versionOpen&&<div id="office-version-details" className="ml-1 w-72 max-w-[calc(100vw-1.5rem)] rounded-xl bg-black/85 p-3 text-xs leading-relaxed text-white shadow-lg backdrop-blur-sm">
              <p className="font-bold">{versionLabel}</p>
              <p className="mt-1 break-all">版本 {OFFICE_BUILD_TAG} · {OFFICE_BUILD_ID.slice(0,8)}</p>
              <p className="break-all text-white/80">服务端 {data.buildTag} · {data.buildId?.slice(0,8)??"未提供构建标识"}</p>
              {office.isError&&<p className="mt-1">版本检查失败，当前展示最近一次收到的数据。</p>}
              {newerBuild&&<button type="button" aria-label="办公室有新版本，点击刷新页面" disabled={refreshingVersion}
                className="mt-2 rounded-lg bg-[var(--danger-solid)] px-3 py-2 text-xs font-bold text-white disabled:opacity-80"
                onClick={()=>{setRefreshingVersion(true);void refreshToNewVersion();}}>
                {refreshingVersion?"正在刷新到新版本…":"刷新到新版本"}
              </button>}
            </div>}
          </div>
                    {SceneComp ? (
            <SceneComp cardroomRpc={viewer?.you.owner===true?{read:()=>api.readCardroom({}),prepare:v=>api.prepareCardroom(v),start:v=>api.startCardroomRound(v),play:v=>api.playCardroom(v),leave:v=>api.leaveCardroom(v)}:undefined} activeExpansion={expansionLive.data} themeMode={officeTheme.mode} onThemeMode={officeTheme.setMode}
              members={sceneMembers}
              doingTitles={doingTitles}
              taskBoardRows={taskBoardRows}
              musicPlaying={player.isPlaying}
              attentionCount={attentionCount}
              concludedCount={stats.concluded}
              speeches={latestSpeeches}
              autonomyOwner={viewer?.you.owner===true}
              autonomyEnabled={viewer?.you.owner===true&&autonomy.state.data?.settings.enabled===true}
              autonomyCommand={viewer?.you.owner===true?autonomy.command:null}
              onAutonomyScene={autonomy.setScene}
              onAutonomyReport={autonomy.report}
              onOpenAutonomy={viewer?.you.owner===true?()=>setDrawer({kind:"autonomy"}):undefined}
              paused={drawer != null || confirmDelete != null}
              canControlBoss={!readOnly}
              controlledId={controlledId}
              onControlledChange={setControlledId}
              onEncounterChat={(memberId, message, history, scene) =>
                encounterChat.mutateAsync({
                  memberId,
                  message,
                  history,
                  sceneName: scene.name,
                  sceneBackground: scene.background,
                  controlledName: scene.controlledName,
                  signal: scene.signal,
                })
              }
              onSpeechClick={(memberId, speech) => {
                setHudExpanded(false);
                const task =
                  speech.taskId != null ? tasks.find((t) => t.id === speech.taskId) : undefined;
                if (task) openTaskDetail(task);
                else if (memberId !== 0) setDrawer({ kind: "member", id: memberId });
                else setDrawer({ kind: "team" });
              }}
              onSelectMember={(sceneMember) => {
                const member = members.find((m) => m.id === sceneMember.id);
                if (member) {
                  setHudExpanded(false);
                  setDrawer({ kind: "member", id: member.id });
                }
              }}
              onBossClick={() => {
                setHudExpanded(false);
                setDrawer({ kind: "team" });
              }}
              onHotspot={(id) => {
                setHudExpanded(false);
                setDrawer({ kind: id });
              }}
            />
          ) : (
            /* 3D scene still loading (or its chunk failed): the office
               functions open from here right away — nobody waits on
               three.js to see the task board. */
            <div className="flex h-full w-full flex-col items-center justify-center gap-4 bg-[var(--surface)] px-6 text-center">
              <p role="status" className="text-base font-black text-[var(--text)]">
                {sceneLoadFailed ? "3D 办公室没加载出来" : "正在布置办公室…"}
              </p>
              <p className="-mt-2 text-sm text-[var(--dim)]">
                {sceneLoadFailed
                  ? "功能都在下面，点开照样用；也可以重试加载 3D。"
                  : "任务和公告已经好了，先点下面看，3D 随后就到。"}
              </p>
              <div className="flex max-w-lg flex-wrap items-center justify-center gap-2">
                {sceneLoadFailed && (
                  <button
                    type="button"
                    className="rounded-full bg-[var(--danger-solid)] px-5 py-2.5 font-bold text-white shadow-lg transition-transform active:scale-95"
                    onClick={() => {
                      setSceneLoadFailed(false);
                      setSceneLoadEpoch((n) => n + 1);
                    }}
                  >
                    重新加载 3D 办公室
                  </button>
                )}
                {(
                  [
                    ["tasks", "任务板"],
                    ["meeting", "会议桌"],
                    ["announcements", "公告栏"],
                    ["coffee", "咖啡角"],
                    ["music", "唱片机"],
                    ["sofa", "休息区"],
                    ["portal", "传送门"],
                    ["team", "团队"],
                  ] as const
                ).map(([kind, label]) => (
                  <button
                    key={kind}
                    type="button"
                    className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-bold text-[var(--on-accent)] shadow-lg transition-transform active:scale-95"
                    onClick={() => {
                      setHudExpanded(false);
                      setDrawer({ kind });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* A failed background refresh keeps the last good data; say
              so plainly instead of silently showing old tasks. */}
          {office.isError && data.buildTag <= OFFICE_BUILD_TAG && (
            <div className="absolute inset-x-0 top-16 z-10 flex justify-center px-4">
              <button
                type="button"
                aria-label="数据刷新失败，点击重试"
                className="pop-in rounded-full bg-[#a8432a]/95 px-4 py-2 text-sm font-bold text-white shadow-2xl ring-1 ring-white/40 backdrop-blur-md transition-transform active:scale-95"
                onClick={() => void office.refetch()}
              >
                刷新失败，显示的是 {formatClock(office.dataUpdatedAt)} 的数据，点这里重试
              </button>
            </div>
          )}

          {attentionCount > 0 ? (
            <div className="absolute inset-x-0 top-3 z-10 flex justify-center px-4">
              <button
                type="button"
                aria-label={
                  stats.concluded > 0
                    ? `有 ${stats.concluded} 个任务已出结论，等老板认领开发，打开任务板`
                    : expiredDiscussing.length > 0
                      ? `有 ${expiredDiscussing.length} 个任务讨论已超时，老板可直接定结论开发，打开任务板`
                      : `有 ${stats.discussing} 个任务开会讨论中，打开任务板提意见`
                }
                className={`pop-in flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold text-white shadow-2xl ring-1 ring-white/40 backdrop-blur-md transition-transform active:scale-95 ${
                  stats.concluded > 0 || expiredDiscussing.length > 0
                    ? "bg-[#a8432a]/95"
                    : "bg-[#1f2d38]/88"
                }`}
                onClick={() => {
                  setHudExpanded(false);
                  setDrawer({ kind: "tasks" });
                }}
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[var(--sunny)]"
                />
                {stats.concluded > 0
                  ? `${stats.concluded} 个任务已出结论，等老板认领开发 ›`
                  : expiredDiscussing.length > 0
                    ? `${expiredDiscussing.length} 个任务讨论已超时，定结论开干 ›`
                    : `${stats.discussing} 个任务讨论中（限时10分钟），来提意见 ›`}
              </button>
            </div>
          ) : (
            readOnly && (
              <div
                role="status"
                className="absolute inset-x-0 top-3 z-10 flex justify-center px-4"
              >
                <p className="rounded-full bg-[#1f2d38]/80 px-4 py-1.5 text-center text-xs font-medium text-[#eef4f7] shadow-lg ring-1 ring-white/35 backdrop-blur-md">
                  新任务先开会讨论10分钟、按岗位提意见，超时不等齐，结论交给老板开发
                </p>
              </div>
            )
          )}

          {!data.initialized && (
            <div className="absolute inset-x-4 top-14 z-10 mx-auto max-w-md rounded-[24px] bg-[var(--sunny)]/95 px-5 py-4 text-[var(--text)] shadow-2xl backdrop-blur-md">
              <h2 className="text-lg font-black">办公室还没开张</h2>
              <p className="mt-0.5 text-sm">
                四位成员已经到齐：多啦A、Hana、Ziggy 和恒恒的 Muse。
                {readOnly ? "等老板安静开张，就能看到他们入座工位。" : "点下面按钮，安静老板就请他们入座工位。"}
              </p>
              {!readOnly && (
                <button
                  type="button"
                  className="mt-3 rounded-full bg-[#14424d] px-5 py-2.5 font-semibold text-white shadow-lg disabled:opacity-50"
                  disabled={initialize.isPending}
                  onClick={() => initialize.mutate()}
                >
                  {initialize.isPending ? "正在开张……" : "开张，请成员入座"}
                </button>
              )}
            </div>
          )}

          {members.length === 0 && data.initialized && (
            <div
              className="absolute inset-x-0 z-10 flex justify-center px-4"
              style={{
                bottom:
                  "calc(max(var(--bottom-padding, 0px), var(--twsa-safe-area-inset-bottom, 0px)) + 64px)",
              }}
            >
              <p className="rounded-full bg-[#1f2d38]/80 px-4 py-1.5 text-center text-xs font-medium text-[#eef4f7] shadow-lg ring-1 ring-white/35 backdrop-blur-md">
                {readOnly ? "工位还空着，老板一个人在办公室里。" : "工位还空着，点老板桌请打工人进来。"}
              </p>
            </div>
          )}

          {/* Team faces: a small stacked pile in the bottom-left.
              Tap to fan out; while fanned out, tapping a face switches
              the third-person camera to that person and hands over
              control of them (visitors tap through to the member card
              instead). It sits just above the Muse bottom bar. */}
          <div
            className="absolute left-3 z-10"
            style={{
              bottom:
                "calc(max(var(--bottom-padding, 0px), var(--twsa-safe-area-inset-bottom, 0px)) + 12px)",
            }}
          >
            {!hudExpanded ? (
              <button
                type="button"
                aria-label={
                  readOnly
                    ? `展开团队头像（共 ${members.length + 1} 人）`
                    : `展开团队头像，切换操作人物（共 ${members.length + 1} 人）`
                }
                aria-expanded={false}
                className="pop-in flex min-h-0 items-center rounded-full bg-[#1f2d38]/60 py-1 pl-1 pr-1.5 shadow-2xl ring-1 ring-white/35 backdrop-blur-md transition-transform active:scale-95"
                style={{ transformOrigin: "0 100%" }}
                onClick={() => setHudExpanded(true)}
              >
                <span
                  aria-hidden="true"
                  className="relative block h-[22px] w-[22px] shrink-0 overflow-hidden rounded-full ring-1 ring-white/70"
                  style={{ zIndex: members.length + 1 }}
                >
                  <img
                    src={BOSS_AVATAR.url} onError={onAvatarError}
                    alt=""
                    className="h-full w-full object-cover"
                    style={{ objectPosition: BOSS_AVATAR.objPos }}
                  />
                </span>
                {members.map((member, i) => {
                  const avatar = avatarForMember(member.name);
                  return (
                    <span
                      key={member.id}
                      aria-hidden="true"
                      className="relative -ml-4 block h-[22px] w-[22px] shrink-0 overflow-hidden rounded-full bg-white"
                      style={{
                        zIndex: members.length - i,
                        boxShadow: `0 0 0 1.5px ${member.color}`,
                      }}
                    >
                      {avatar ? (
                        <img
                          src={avatar.url} onError={onAvatarError}
                          alt=""
                          className="h-full w-full object-cover"
                          style={{ objectPosition: avatar.objPos }}
                        />
                      ) : (
                        <span
                          className="flex h-full w-full items-center justify-center text-sm font-black text-white"
                          style={{ backgroundColor: member.color }}
                        >
                          {member.name.slice(0, 1)}
                        </span>
                      )}
                    </span>
                  );
                })}
                <span
                  aria-hidden="true"
                  className="ml-1 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-white/92 text-xs font-black leading-none text-[#1f2d38]"
                >
                  ›
                </span>
              </button>
            ) : (
              <div
                className="pop-in w-[calc(100vw-24px)] max-w-[460px] rounded-[26px] bg-[#1f2d38]/70 px-2 pb-2 pt-1.5 shadow-2xl ring-1 ring-white/35 backdrop-blur-md"
                style={{ transformOrigin: "0 100%" }}
              >
                <div className="flex items-center gap-1.5 px-1 pb-1">
                  <p className="min-w-0 flex-1 truncate text-[11px] font-bold text-white/85">
                    {readOnly
                      ? "点头像看成员卡"
                      : "点头像切换操作人物 · 锁定镜头时平滑定位"}
                  </p>
                  <button
                    type="button"
                    aria-label="收起团队头像"
                    aria-expanded={true}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/92 text-sm font-black leading-none text-[#1f2d38] transition-transform active:scale-90"
                    onClick={() => setHudExpanded(false)}
                  >
                    ‹
                  </button>
                </div>
                <div className="flex items-start gap-1">
                  <button
                    type="button"
                    aria-label={
                      readOnly
                        ? "老板安静，打开团队"
                        : `切换到安静并操作安静${controlledId === 0 ? "（当前操作中）" : ""}`
                    }
                    aria-pressed={!readOnly && controlledId === 0}
                    className="flex min-w-0 flex-1 flex-col items-center gap-0.5 transition-transform active:scale-90"
                    onClick={() => {
                      if (readOnly) {
                        setHudExpanded(false);
                        setDrawer({ kind: "team" });
                      } else {
                        pickControlled(0);
                      }
                    }}
                  >
                    <span
                      className="relative block h-11 w-11 overflow-hidden rounded-full"
                      style={{
                        boxShadow:
                          !readOnly && controlledId === 0
                            ? "0 0 0 3px #e9c46a"
                            : "0 0 0 2px rgba(255,255,255,0.8)",
                      }}
                    >
                      <img
                        src={BOSS_AVATAR.url} onError={onAvatarError}
                        alt=""
                        className="h-full w-full object-cover"
                        style={{ objectPosition: BOSS_AVATAR.objPos }}
                      />
                    </span>
                    <span
                      className={`w-full truncate text-center text-[10px] leading-tight ${
                        !readOnly && controlledId === 0
                          ? "font-black text-[#e9c46a]"
                          : "font-medium text-white/90"
                      }`}
                    >
                      安静{!readOnly && controlledId === 0 ? " · 操作中" : ""}
                    </span>
                  </button>
                  {members.map((member) => {
                    const avatar = avatarForMember(member.name);
                    const selected = !readOnly && controlledId === member.id;
                    return (
                      <button
                        key={member.id}
                        type="button"
                        aria-label={
                          readOnly
                            ? `${member.name}，${STATUS_LABEL[member.status]}，打开成员卡`
                            : `切换到${member.name}并操作${member.name}${selected ? "（当前操作中）" : ""}`
                        }
                        aria-pressed={selected}
                        className="flex min-w-0 flex-1 flex-col items-center gap-0.5 transition-transform active:scale-90"
                        onClick={() => {
                          if (readOnly) {
                            setHudExpanded(false);
                            setDrawer({ kind: "member", id: member.id });
                          } else {
                            pickControlled(member.id);
                          }
                        }}
                      >
                        <span
                          className="relative block h-11 w-11 rounded-full"
                          style={{
                            boxShadow: selected
                              ? "0 0 0 3px #e9c46a"
                              : `0 0 0 2px ${member.color}`,
                          }}
                        >
                          {avatar ? (
                            <img
                              src={avatar.url} onError={onAvatarError}
                              alt=""
                              className="h-full w-full rounded-full object-cover"
                              style={{ objectPosition: avatar.objPos }}
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="flex h-full w-full items-center justify-center rounded-full text-sm font-black text-white"
                              style={{ backgroundColor: member.color }}
                            >
                              {member.name.slice(0, 1)}
                            </span>
                          )}
                          <span
                            aria-hidden="true"
                            className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white"
                            style={{ backgroundColor: STATUS_DOT[member.status] }}
                          />
                        </span>
                        <span
                          className={`w-full truncate text-center text-[10px] leading-tight ${
                            selected
                              ? "font-black text-[#e9c46a]"
                              : "font-medium text-white/90"
                          }`}
                        >
                          {member.name}
                          {selected ? " · 操作中" : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>

      </OneScreen.Fill>

      {/* Scene drawer: game-style sheet with spring entrance + glass. */}
      {/* pb-28 lifts the sheet (and its bottom buttons) clear of the
          Muse app's own bottom bar floating over the page edge. */}
      {drawer && (
        <div className="fixed inset-0 z-40 flex items-end justify-center px-3 pb-28 pt-12 sm:items-center sm:p-6">
          <button
            type="button"
            aria-label="关闭弹窗"
            className="backdrop-in absolute inset-0 bg-black/35 backdrop-blur-[2px]"
            onClick={() => setDrawer(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={drawerTitle}
            className="sheet-in office-scroll-shell relative max-h-[calc(100dvh-10.5rem)] w-full max-w-xl rounded-[28px] bg-[var(--surface)]/95 shadow-[0_24px_60px_rgba(15,30,42,0.45)] ring-1 ring-[#94a8b8]/40 backdrop-blur-xl sm:max-h-[84dvh]"
          >
            <div className="office-scroll-body office-scroll-drawer" tabIndex={0}>
              <div aria-hidden="true" className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-[#94a8b8]/60" />
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-lg font-black">{drawerTitle}</h2>
                <button
                  type="button"
                  aria-label="关闭"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-alt)] text-lg font-bold leading-none transition-transform active:scale-90"
                  onClick={() => setDrawer(null)}
                >
                  ×
                </button>
              </div>
              {renderDrawerBody()}
            </div>
          </div>
        </div>
      )}

      {/* Confirm dialog */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-6 pb-28 pt-6 sm:p-6">
          <button
            type="button"
            aria-label="取消删除"
            className="backdrop-in absolute inset-0 bg-black/40 backdrop-blur-[2px]"
            onClick={() => setConfirmDelete(null)}
          />
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={`确定要删除${confirmDelete.label}吗`}
            className="pop-in relative w-full max-w-sm rounded-[28px] bg-[var(--surface)]/95 p-6 text-center shadow-[0_24px_60px_rgba(15,30,42,0.45)] ring-1 ring-[#94a8b8]/40 backdrop-blur-xl"
          >
            <p className="font-bold">确定要删除{confirmDelete.label}吗？</p>
            <p className="mt-1 text-sm text-[var(--dim)]">删了可找不回来。</p>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                className={`${ghostBtn} flex-1 rounded-full`}
                onClick={() => setConfirmDelete(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="flex-1 rounded-full bg-[var(--danger-solid)] px-4 py-2 font-semibold text-white shadow-lg disabled:opacity-50"
                disabled={doDelete.isPending}
                onClick={() => doDelete.mutate()}
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}

      {liveFeedEnabled&&<LiveFeed items={liveFeedItems} hidden={!!confirmDelete}/>}
      {notices[0]&&<NoticeCard key={notices[0].id} notice={notices[0]} hidden={!!confirmDelete} onDismiss={closeNotice}/>}
    </OneScreen>
  );
}
