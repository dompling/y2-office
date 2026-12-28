import {DoorOcclusionCandidates} from "./engine/doorOcclusion";
import {DoorController} from "./engine/doorMotion";
import {doorAnimations} from "./engine/doorAnimations";
import {openAuthoredGymDoor,buildExpansionPortal,type ExpansionPortalId,type ExpansionPortalVisual} from "./world/runtime/gymDoorGeometry";
import {expansionFence} from "../../server/src/world/expansion";
import {GymHud} from "./world/runtime/GymHud";
import {gymAnimations,attachGymProps} from "./engine/gymAnimations";
import {gymFence,gymSurfaceHeight,type GymActivity} from "../../server/src/world/gymExpansion";
import {CardroomHud,useCardroom,roundOpen} from "./world/runtime/CardroomHud";
import {CardroomTable} from "./world/runtime/cardroomTable";
import {cardroomSpecs,type CardroomGame} from "../../server/src/games/tableLayout";
import type {CardroomRpc} from "../../server/src/games/cardroomProtocol";
import {prepareExpansion,canSaveExpansionState,type ExpansionDelivery,type PreparedExpansion} from "./world/runtime/expansionRuntime";
import {openAuthoredDoor,buildExpansionVisual} from "./world/runtime/expansionGeometry";
import {GuestView} from "./world/editor/Sharing";
import {api as worldApi} from "./api";
import {createNavigation} from "./world/runtime/navigation";
import {legacyStations} from "./world/runtime/legacyStations";
import {deferCoveredStartupDraw,showStartup,finishStartup,describeAsset,StartupPackageLedger} from "./startupStatus";
import { beginLounger,advanceLounger,requestLoungerExit,sampleLounger,validateLoungerPlan,LOUNGER_CLIPS,type LoungerPlan,type LoungerState,type LoungerClip,type LoungerPhase } from "./engine/loungerMotion";
import { supportedStationAction } from "./engine/stationPose";
import { resolveSceneActivity, SCENE_ACTIVITY_CLIP } from "./engine/sceneActivity";
import { sceneActivitiesForMap } from "./maps/sceneActivities.config";
import { exclusiveStation, stationsConflict } from "./engine/stationOccupancy";
import type { AutonomyCommand, AutonomyMap, AutonomyReceipt, AutonomyScene } from "./AutonomyPanel";
import type { VerifiedEncounterReply } from "./encounterClient";
// Y2 事务所 scene engine — game-style, map-plugin driven.
//
// The building itself is a replaceable map plugin (see ./maps/): this
// file is the engine that renders whichever plugin is selected and
// simulates the people in it. Adding a map later = one plugin file +
// one registry line; nothing here changes.
//
// Two cameras, like a game:
//  - Free camera: manually pan, orbit and zoom; no actor following.
//    Click/tap moves the selected person. The reset icon centers once.
//  - Whole-map view is an explicit cutaway preset.
// Dialogue may request the connected member’s real Muse reply through the existing service.
//
// Behaviour is driven by real data: discussing members gather at the
// meeting table (boss presents at the task board), busy members type
// at their own station, slackers take the sofa, the boss developing
// is locked at her desk, idle people mostly work at their station
// with occasional wanders, ambient workday chat bubbles every few
// seconds (local play, never recorded). Real speeches bubble once,
// never replayed on open. Tapping a person greets first (turn, wave,
// a line); tapping again opens their drawer. Everyone's spot is
// saved in this browser, so reopening finds people where they were.
import { useEffect, useId, useMemo, useRef, useState, type ComponentProps, type CSSProperties } from "react";
import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import {
  MAP_PLUGINS,
  getMapPlugin,
  getMapFallbackReason,
  loadSavedMapId,
  saveMapId,
  type MapStation,
  type OfficeMapPlugin,
  type StationAction,
} from "./maps";
import { getRolePlugin, mintTemplate, type RolePlugin } from "./plugins/characters";
import { pluginRegistry } from "./plugins";
import { AssetSession, compiledPackageBytes, assetCacheStats, type AssetStatus, type AssetLease } from "./plugins/assetRuntime";
import { PerformanceProbe,gamePerfEnabled } from "./engine/performanceProbe";
import { StaticMapBatches,STATIC_PICK_LAYER,staticBatchEnabled } from "./engine/staticMapBatches";
import { PreparedAssets } from "./engine/preparedAssets";
import { NearestNavIndex } from "./engine/navigationIndex";
import { RuntimeClock } from "./engine/runtimeClock";
import { coffeeAnimations,coffeeExpiry,coffeeStorage,pickupCoffee,readCoffee,writeCoffee,COFFEE_SIP_MS } from "./engine/coffeeCarry";
import { VirtualJoystick } from "./VirtualJoystick";
import { combineMovement, interpolateMotion, interpolateStairMotion, locomotionCue, type MotionPose, type MotionVector } from "./engine/motionPresentation";
import { WorldManager } from "./engine/worldManager";
import { disposeObjectTrees } from "./plugins/disposal";
import { decodeEmbeddedTexture,disposeDecodedTexture,parseEmbeddedGltf } from "./plugins/embeddedTextures";
import { qualityProfile, QUALITY_LABEL, readRenderQuality, saveRenderQuality, slowManualFrames, textureAnisotropy, readNativeAA, alphaCoverageAllowed, aaDisplaySampling, hasNativeMsaa, knownNoMsaa, type RenderQuality } from "./plugins/quality";
import { MapPackIndex } from "./plugins/mapPack";
import {cameraTransitionKind,cameraBlendSeconds,blendCameraPose,cameraFadeStep,cameraTransitionDt,restoredPersonalDistance,type CameraTransitionKind} from "./engine/cameraTransition";
import {initialCameraMode, relativeMotion, THIRD_PERSON, thirdPersonMovementYaw, godElevation, godCameraBasis, cameraDragMode, godFitDistance, isTap, viewFov, manualViewFov, CAMERA_ZOOM, zoomLimit, wheelZoom, classifyGesture, cameraPosition, cameraDirection, cameraElevation, indoorCameraLimit, cameraZoomLimits, panManualCamera, orbitManualCamera, resetCameraCandidates, zoomManualCamera, scaleZoom, restoreManualCamera, savedManualCamera, type ManualCameraPose, type SavedManualCamera, type CameraPoint } from "./engine/cameraInput";
import {OfficeDisplays} from "./engine/officeDisplays";
import { furnishStudio } from "./engine/studioFurniture";
import { studioDecor } from "./engine/studioDecor";
import { studioId } from "./maps/studioLayout";
import {TaskBoardDisplay} from "./engine/taskBoardDisplay";
import type {TaskBoardRow} from "./engine/taskBoardData";
import { applyMapArtDirection,applyMapFurniture,mapHudPalette } from "./engine/mapArtDirection";
import { CAMERA_LOCK_KEY,readCameraLock,cameraFollowActive,followCameraTarget,followCameraDistance,pointDistance,stairFollowLimit } from "./engine/cameraFollow";
import { CameraBlockerIndex } from "./engine/cameraBlockerIndex";
import { OcclusionFadeController } from "./engine/occlusionFade";
import { MapSurroundings } from "./engine/mapSurroundings";
import { getThemeAtmosphere, resolveSceneTheme, resolveSurroundingsEnabled } from "./engine/themeAtmosphere";
import { AssetStreamer, resolveStreamingEnabled } from "./engine/assetStreamer";
import {actorFloor,godActorVisible,godFloorBounds,centerGodFloor,fitGodFloor,type FloorFocus,type ActorFloor} from "./engine/godFloorView";
import { nextWalkSurface, walkSurfaceHeight, walkSupportContains, raisedWalkingHeight, stairEnvelope, stairHeight, stairInterior, stairLane, stairBodyHeading, stairTravelHeading, stairTreadCenter } from "./engine/navigationSurface";
import { furthestDirectionalGround,projectedGroundIntent,stairClickTarget } from "./engine/directionalNavigation";
import { mountSceneObject, type MountedSceneObject } from "./plugins/sceneObjectsRuntime";

import type {ThemeMode} from "./ui/officeTheme";
const FIELDS = actionFields<typeof Actions>();
type HudIconName="gear"|"info"|"help"|"eye"|"third"|"god"|"map"|"quality"|"all"|"floor1"|"floor2"|"office"|"island"|"rocket"|"auto"|"balanced"|"hd"|"close"|"focus"|"lock"|"unlock"|"sun"|"moon"|"system"|"fit"|"stick";
function SceneHudIcon({name}:{name:HudIconName}){
  let shape;
  switch(name){
    case "sun":shape=<><circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/></>;break;
    case "moon":shape=<path d="M21 14a9 9 0 1 1-11-11c-2 7 4 13 11 11z"/>;break;
    case "system":shape=<><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/></>;break;
    case "gear":shape=<><path d="M10 3h4l.7 2.6 2 .9 2.4-1.2 2 3.4-1.8 2v2.5l1.8 2-2 3.4-2.4-1.2-2 .9L14 21h-4l-.7-2.7-2-.9-2.4 1.2-2-3.4 1.8-2v-2.5l-1.8-2 2-3.4 2.4 1.2 2-.9z"/><circle cx="12" cy="12" r="3.2"/></>;break;
    case "info":shape=<><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01" strokeWidth="2.5"/></>;break;
    case "help":shape=<><circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4.4 2.65c-1 .55-1.4 1-1.4 2.35m0 3h.01" strokeWidth="2"/></>;break;
    case "lock":shape=<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2"/></>;break;
    case "unlock":shape=<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.8-1.2M12 15v2"/></>;break;
    case "stick":shape=<><circle cx="12" cy="12" r="9"/><path d="M12 12l4-4"/><circle cx="16" cy="8" r="3" fill="currentColor"/></>;break;
    case "fit":shape=<><path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/><rect x="8" y="8" width="8" height="8" rx="1"/></>;break;
    case "focus":shape=<><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/></>;break;
    case "eye":shape=<><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.7"/></>;break;
    case "third":shape=<><circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3H3z"/><rect x="16" y="5" width="6" height="5" rx="1"/><path d="m16 8-3 1"/></>;break;
    case "god":shape=<><path d="m12 2 10 5-10 5L2 7zM2 7v10l10 5 10-5V7M12 12v10"/><path d="m7 4.5 10 5"/></>;break;
    case "map":shape=<><path d="m3 5 6-3 6 3 6-3v17l-6 3-6-3-6 3zM9 2v17M15 5v17"/><circle cx="12" cy="11" r="1.4" fill="currentColor"/></>;break;
    case "quality":shape=<><path d="m12 3 8 8-8 10-8-10zM4 11h16M12 3l-3 8 3 10 3-10z"/><path d="M21 3v4m-2-2h4"/></>;break;
    case "all":case "floor1":case "floor2":shape=<><path d="m12 2 9 5-9 5-9-5z" fill={name==="floor2"?"currentColor":"none"}/><path d="m3 12 9 5 9-5M3 12v5l9 5 9-5v-5" fill={name==="floor1"?"currentColor":"none"}/>{name==="all"&&<path d="M12 12v5" strokeDasharray="2 2"/>}</>;break;
    case "office":shape=<><path d="M3 21V4h12v17M15 10h6v11H3M6 8h2m3 0h1M6 12h2m3 0h1M6 16h2m3 0h1M18 14v2"/></>;break;
    case "island":shape=<><path d="M12 15c0-5 1-8 4-11M16 4c-4-3-7-1-8 2 3-1 5 0 8-2 4-1 7 1 6 4-3-2-4-2-6-4M16 4c1-3 4-3 5-2M3 18c2-3 16-3 18 0M2 21h20"/></>;break;
    case "rocket":shape=<><path d="M10 15c-2-2-2-4-1-7 2-4 7-6 12-6 0 5-2 10-6 12-3 1-5 1-7-1M9 8l-5 2-1 5 6-2m6 2-2 6 5-1 2-5"/><circle cx="16" cy="7" r="2"/><path d="M7 17 3 21m6-2-2 3"/></>;break;
    case "auto":shape=<><path d="M3 17a9 9 0 0 1 18 0M12 17l4-5M5 17h14"/><circle cx="12" cy="17" r="1.3" fill="currentColor"/></>;break;
    case "balanced":shape=<><path d="m12 3 8 8-8 10-8-10zM4 11h16M9 11l3 10 3-10"/></>;break;
    case "hd":shape=<><path d="m12 3 8 8-8 10-8-10zM4 11h16M9 11l3 10 3-10"/><path d="M21 1v4m-2-2h4M3 2v4M1 4h4"/></>;break;
    case "close":shape=<path d="m6 6 12 12M18 6 6 18"/>;break;
  }
  return <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{shape}</svg>;
}
function SceneHudButton({icon,label,active=false,className="",...props}:ComponentProps<"button">&{icon:HudIconName;label:string;active?:boolean}){
  return <button type="button" title={label} aria-label={label} {...props}
    className={"grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/15 shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--scene-hud-focus)] disabled:opacity-35 "+(active?"bg-[var(--scene-hud-active)] text-[color:var(--scene-hud-active-ink)]":"bg-[var(--scene-hud-button)] text-[#fff5df] hover:bg-[var(--scene-hud-hover)]")+" "+className}>
    <SceneHudIcon name={icon}/>
  </button>;
}


export type SceneStatus = "idle" | "busy" | "meeting" | "slacking" | "offline";

export interface SceneMember {
  id: number;
  name: string;
  role?: string;
  color: string;
  status: SceneStatus;
}

export type HotspotId =
  | "announcements"
  | "tasks"
  | "team"
  | "meeting"
  | "coffee"
  | "sofa"
  | "music"
  | "portal";

export interface SceneSpeech {
  id: string;
  text: string;
  kindLabel: string;
  taskId?: number;
  at: number;
}

export interface EncounterHistoryItem {
  from: "boss" | "member";
  text: string;
}

interface Props {
  /** Server-owned committed expansion revision, delivered by the trusted
   * host. Omitted in current deployments until the approved MCP bridge is
   * installed; never accept a preview/draft from URL or local storage. */
  activeExpansion?:ExpansionDelivery;
  cardroomRpc?:CardroomRpc;
  themeMode?:ThemeMode;
  onThemeMode?:(mode:ThemeMode)=>void;
  members: SceneMember[];
  doingTitles: Record<number, string>;
  taskBoardRows?: readonly TaskBoardRow[];
  musicPlaying?: boolean;
  attentionCount?: number;
  concludedCount?: number;
  speeches?: Record<number, SceneSpeech | undefined>;
  autonomyOwner?: boolean;
  autonomyEnabled?: boolean;
  autonomyCommand?: AutonomyCommand | null;
  onAutonomyScene?: (scene:AutonomyScene|null)=>void;
  onAutonomyReport?: (receipt:AutonomyReceipt)=>Promise<boolean>;
  onOpenAutonomy?: ()=>void;
  /** True while a drawer/dialog is open: keys and dragging rest. */
  paused?: boolean;
  /** The owner controls a person in third person; shared employees
   *  get the god view (and can still tap people/hotspots). */
  canControlBoss?: boolean;
  /** Who the third-person camera follows / WASD drives (0 = boss).
   *  Picked from the bottom avatar menu; remembered by the parent. */
  controlledId?: number;
  onControlledChange?: (personId: number) => void;
  onSelectMember: (member: SceneMember) => void;
  onBossClick?: () => void;
  onHotspot?: (id: HotspotId) => void;
  onSpeechClick?: (memberId: number, speech: SceneSpeech) => void;
  /** Face-to-face dialogue with a member the boss walked up to. */
  onEncounterChat?: (
    memberId: number,
    message: string,
    history: EncounterHistoryItem[],
    scene: { name: string; background: string; controlledName: string; signal:AbortSignal },
  ) => Promise<VerifiedEncounterReply>;
}

export type OfficeSceneProps = Props;

const STATUS_DOT: Record<SceneStatus, string> = {
  idle: "#35c26e",
  busy: "#f2b33d",
  meeting: "#9b6dd6",
  slacking: "#4aa3d8",
  offline: "#9a958c",
};
const STATUS_LABEL: Record<SceneStatus, string> = {
  idle: "空闲",
  busy: "忙碌",
  meeting: "开会讨论中",
  slacking: "摸鱼休息",
  offline: "离线",
};

type StationKind = "boss" | "desk" | "design" | "coffee";
function stationKind(name: string): StationKind {
  if (/gemini/i.test(name)) return "design";
  if (/大宝|gpt|chatgpt|openai|dots/i.test(name)) return "coffee";
  return "desk";
}

interface Person {
  id: number;
  name: string;
  role: string;
  color: string;
  status: SceneStatus;
  isBoss: boolean;
  kind: StationKind;
  deskIndex: number;
}

type ViewMode = "fps" | "boss" | "god";

const PI = Math.PI;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const swingTo = (a: number, b: number, f: number) =>
  a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * f;

interface Bubble {
  personId: number;
  speech: SceneSpeech;
  /** Tap greeting (local play), not a recorded speech. */
  react?: boolean;
}

interface DialogueState {
  memberId: number;
  messages: EncounterHistoryItem[];
  sending: boolean;
  error: string;
  relayedNote: boolean;
}

const QUICK_LINES = ["最近忙什么？", "汇报一下进度", "有什么需要我拍板的？", "辛苦了，休息一下"];

// Last-time scene state per map plugin, in this browser: everyone's
// spot + action + status, the camera, and which view was open.
// Reopening (or switching back to a map) resumes exactly there.
export interface SavedSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  dest: string | null;
  action?: string;
  status?: string;
  walking?: boolean;
}
export interface SavedSceneState {
  at?: number;
  expansionRevision?:number;
  people?: Record<string, SavedSpot>;
  peopleById?: Record<string, SavedSpot>;
  viewMode?: ViewMode;
  viewVersion?: number;
  controlledId?: number;
  controlledManual?:boolean;
  cam?: { yaw: number; el: number; dist: number; pitch?: number; zoomDistance?:number; fpsZoom?:number };
  god?: { x: number; y: number; z: number; yaw: number; el: number; dist: number; autoFit?: boolean; focus?: FloorFocus };
  manualCamera?: SavedManualCamera;
}
export function sceneStateKey(mapId: string) {
  if(mapId===studioId)return "y2-office-positions-v4-"+mapId;
  return `y2-office-positions-v3-${mapId}`;
}
export function loadSavedSceneState(mapId: string): SavedSceneState {
  for (const key of [sceneStateKey(mapId), `y2-office-positions-v2-${mapId}`]) {
    try {
      const raw = window.localStorage.getItem(key);
      if(raw){
        const state=JSON.parse(raw) as SavedSceneState;
        if(!state||typeof state!=="object"||Array.isArray(state))continue;
        if(state.viewMode!=="god"&&state.viewMode!=="boss"&&state.viewMode!=="fps")delete state.viewMode;
        return state;
      }
    } catch {
      // Storage unavailable or corrupt: open fresh.
    }
  }
  return {};
}

type WorldSlot={id:string;key:number;revision?:number;expansion?:PreparedExpansion;initialView?:ViewMode;preflightMs?:number;prepared?:PreparedAssets<GLTF>;preflightBuildingParses?:number;preflightObjectParses?:number};
interface RuntimeProps extends Props {
  worldId:string;
  worldExpansion?:PreparedExpansion;
  worldActive:boolean;
  worldHold:boolean;
  cameraLocked:boolean;
  onCameraLockChange:(locked:boolean)=>void;
  initialView?:ViewMode;
  preflightMs?:number;
  prepared?:PreparedAssets<GLTF>;
  preflightBuildingParses?:number;
  preflightObjectParses?:number;
  mapNotice:{text:string;failed:boolean}|null;
  qualityMode:RenderQuality;
  qualityNotice:string|null;
  onQualityMode(mode:RenderQuality):void;
  onQualityGuard(reason:string):void;
  onMapRequest(id:string):void;
  onViewChange(mode:ViewMode):void;
  onWorldReady():void;
  onWorldFailure(reason:string):void;
}

/** A map switch is a transaction over two independently owned worlds.
 * The current React runtime remains mounted until a hidden but nonzero-sized
 * next world has loaded assets and submitted a real frame. At most one staged
 * world is allowed, and its identity cannot reach persistent storage early. */
export function OfficeScene(props: Props) {
  const [active,setActive]=useState<WorldSlot>(()=>{
    const id=loadSavedMapId(),base=MAP_PLUGINS.find(m=>m.id===id);
    try{
      if(base?.id==="y2-office"&&props.activeExpansion){const expansion=prepareExpansion(base,props.activeExpansion);return {id,key:0,revision:expansion.revision,expansion};}
    }catch{/* The existing staged validation will report bad delivery. */}
    return {id,key:0};
  });
  const worldRef=useRef<WorldManager<WorldSlot>|null>(null);
  if(!worldRef.current)worldRef.current=new WorldManager(active);
  const world=worldRef.current;
  const [staging,setStaging]=useState<WorldSlot|null>(null);
  const [notice,setNotice]=useState<{text:string;failed:boolean}|null>(null);
  const [qualityMode,setQualityMode]=useState<RenderQuality>(readRenderQuality);
  // Preserve the explicit preference across all world transactions. The old
  // format had no lock switch, so missing/legacy settings start locked.
  const [cameraLocked,setCameraLocked]=useState(()=>{
    try{return readCameraLock(window.localStorage.getItem(CAMERA_LOCK_KEY));}catch{return true;}
  });
  function chooseCameraLock(locked:boolean){
    setCameraLocked(locked);
    try{window.localStorage.setItem(CAMERA_LOCK_KEY,locked?"on":"off");}catch{}
  }
  const [qualityNotice,setQualityNotice]=useState<string|null>(null);
  function chooseQuality(mode:RenderQuality,reason?:string){
    setQualityMode(mode);saveRenderQuality(mode);setQualityNotice(reason??null);
  }
  const activeView=useRef<ViewMode|undefined>(undefined);
  const readyKey=useRef<number|null>(null);
  const [readyEpoch,setReadyEpoch]=useState<number|null>(null);
  const attemptedExpansion=useRef<string|null>(null);
  function discard(reason?:string) {
    world.discard();
    setStaging(null);
    setNotice(reason?{text:"切换失败，保留当前地图："+reason,failed:true}:null);
  }
  useEffect(()=>()=>{world.discard();props.onAutonomyScene?.(null);},[world]);
  async function requestMap(id:string) {
    discard();
    const base=MAP_PLUGINS.find(m=>m.id===id);
    let expansion:PreparedExpansion|undefined;
    try{
      if(base?.id==="y2-office"&&props.activeExpansion)expansion=prepareExpansion(base,props.activeExpansion);
    }catch(err){discard(err instanceof Error?err.message:String(err));return;}
    if(id===world.active.id&&(expansion?.revision??0)===(world.active.expansion?.revision??0))return;
    if(id===world.active.id&&(expansion?.revision??0)<(world.active.expansion?.revision??0)){discard("忽略过期扩建版本");return;}
    const next=expansion?.map??base;
    if(!next||!pluginRegistry.get(id)){discard("地图版本或依赖不兼容");return;}
    const session=new AssetSession(2);
    const preflightStart=performance.now();
    const prepared=new PreparedAssets<GLTF>();
    const resumeView=()=>{
      const saved=loadSavedSceneState(id);
      return id===world.active.id&&!canSaveExpansionState(saved.expansionRevision,world.active.expansion?.revision??0)?saved.viewMode??activeView.current:activeView.current;
    };
    const t=world.begin(key=>({slot:{id,key,revision:expansion?.revision,expansion,initialView:resumeView(),prepared,preflightBuildingParses:0,preflightObjectParses:0},
      release:()=>{try{prepared.close();}finally{session.close();}}}));
    setNotice({text:"正在检查 "+next.name+" · 当前地图保持可用",failed:false});
    const parse=parseEmbeddedGltf;
    const dispose=(g:Awaited<ReturnType<typeof parse>>)=>disposeObjectTrees([g.scene]);
    try {
      const lease=await session.acquire(next.modelAsset,b=>{t.slot.preflightBuildingParses=(t.slot.preflightBuildingParses??0)+1;return parse(b);},{attempts:2,priority:100,dispose});
      try {new MapPackIndex(next.id,lease.value.scene,next.nodeGroups);}
      catch(err){dispose(lease.value);lease.release();throw err;}
      prepared.add("building",lease,dispose);
      for(const item of next.sceneObjects)if(item.kind==="model"&&item.asset.required){
        const object=await session.acquire(item.asset,b=>{t.slot.preflightObjectParses=(t.slot.preflightObjectParses??0)+1;return parse(b);},{priority:50,dispose});
        prepared.add("object:"+item.id,object,dispose);
      }
      if(!world.owns(t)||session.signal.aborted){prepared.close();session.close();return;}
      // Keep the canonical byte leases alive until the staging world
      // claims the exact already-validated parsed objects or cancels.
      t.slot.initialView=resumeView();
      t.slot.preflightMs=performance.now()-preflightStart;
      setNotice({text:"正在打开 "+next.name+" · 当前地图保持可用",failed:false});
      setStaging(t.slot);
      world.armTimeout(t,45_000,()=>discard("新场景首帧验证超时"));
    }catch(err){
      if(world.owns(t))discard(err instanceof Error?err.message:String(err));
      else {prepared.close();session.close();}
    }
  }
  useEffect(()=>{
    // Stage the same map on a committed server revision. The visible world
    // stays mounted until the replacement has passed its actual render gate.
    if(!props.activeExpansion||active.id!=="y2-office"||readyEpoch!==active.key)return;
    const incoming=props.activeExpansion.revision;
    if(incoming<=(active.expansion?.revision??0))return;
    const attempt=active.key+":"+incoming;
    if(attemptedExpansion.current===attempt)return;
    attemptedExpansion.current=attempt;
    void requestMap(active.id);
  },[props.activeExpansion?.revision,active.key,active.id,readyEpoch]);
  function publish(slot:WorldSlot) {
    if(!world.commit(slot.key))return;
    // The next runtime is already mounted and rendered. React retains its
    // keyed instance when moving it into the active slot.
    const cmd=props.autonomyCommand;
    if(cmd&&cmd.mapId!==slot.id)void props.onAutonomyReport?.({id:cmd.id,mapId:cmd.mapId,status:"cancelled",detail:"主人切换了地图，本轮未确认完成。"});
    saveMapId(slot.id);
    readyKey.current=slot.key;setReadyEpoch(slot.key);setActive(slot);setStaging(null);setNotice(null);
    props.onAutonomyScene?.({mapId:slot.id as AutonomyMap,ready:true});
  }
  function fail(slot:WorldSlot,reason:string) {
    const kind=world.failureKind(slot.key);
    if(world.active.key===slot.key){props.onAutonomyScene?.(null);const cmd=props.autonomyCommand;
      if(cmd&&cmd.mapId===slot.id)void props.onAutonomyReport?.({id:cmd.id,mapId:cmd.mapId,status:"failed",detail:"游戏场景加载或渲染失败，未确认实际行动。"});}

    if(kind==="staged"){discard(reason);return;}
    // A two-context GPU can lose the original context under pressure. Stop
    // staging immediately and let the active runtime's established retry
    // recover it; never persist the uncommitted map.
    if(kind==="active-with-stage")discard("设备无法同时准备新场景；"+reason);
  }
  const slots=staging?[active,staging]:[active];
  const pendingAnnex=active.id==="y2-office"&&!!props.activeExpansion?.active&&props.activeExpansion.revision>(active.expansion?.revision??0);
  return <div className="absolute inset-0 overflow-hidden">
    {pendingAnnex&&notice?.failed&&<button className="absolute left-3 top-24 z-20 rounded-xl bg-[#183b36] px-3 py-2 text-sm text-white" onClick={()=>void requestMap(active.id)}>棋牌室未挂载 · 重试</button>}
    <style>{`@keyframes y2-world-reveal{from{opacity:1}to{opacity:0}}
      .y2-world-reveal{animation:y2-world-reveal 160ms ease-out both}
      @media(prefers-reduced-motion:reduce){.y2-world-reveal{display:none}}`}</style>{slots.map(slot=>{
    const isActive=slot.key===active.key;
    return <div key={slot.key} className="absolute inset-0" aria-hidden={!isActive||undefined}
      style={{visibility:isActive?"visible":"hidden",pointerEvents:isActive?"auto":"none"}}>
      <OfficeSceneRuntime {...props} speeches={isActive?props.speeches:undefined} musicPlaying={isActive&&props.musicPlaying}
        worldId={slot.id} worldExpansion={slot.expansion} worldActive={isActive} worldHold={isActive&&!!staging} initialView={slot.initialView} preflightMs={slot.preflightMs} prepared={slot.prepared} preflightBuildingParses={slot.preflightBuildingParses} preflightObjectParses={slot.preflightObjectParses}
        mapNotice={isActive?notice:null} onMapRequest={requestMap}
        cameraLocked={cameraLocked} onCameraLockChange={locked=>{if(world.active.key===slot.key)chooseCameraLock(locked);}}
        qualityMode={isActive?qualityMode:"auto"} qualityNotice={isActive?qualityNotice:null}
        onQualityMode={mode=>{if(world.active.key===slot.key)chooseQuality(mode);}}
        onQualityGuard={reason=>{if(world.active.key===slot.key)chooseQuality("auto",reason);}}
        onViewChange={mode=>{if(world.active.key===slot.key)activeView.current=mode;}}
        onWorldReady={()=>{if(world.active.key===slot.key){if(readyKey.current!==slot.key){readyKey.current=slot.key;setReadyEpoch(slot.key);}props.onAutonomyScene?.({mapId:slot.id as AutonomyMap,ready:true});}else publish(slot);}} onWorldFailure={reason=>fail(slot,reason)}/>
      {isActive&&slot.key>0&&<div aria-hidden="true" className="y2-world-reveal pointer-events-none absolute inset-0 z-[7] bg-[var(--surface)]"/>}
    </div>;
  })}</div>;
}

function OfficeSceneRuntime(props: RuntimeProps) {
  const {
    members,
    doingTitles,
    musicPlaying,
    attentionCount = 0,
    concludedCount = 0,
    speeches,
    paused,
    canControlBoss = true,
    controlledId = 0,
  } = props;
  const bossDeveloping = Boolean(doingTitles[0]);
  const discussing = attentionCount - concludedCount > 0;

  const people = useMemo<Person[]>(() => {
    let deskCount = 0;
    const list: Person[] = [
      {
        id: 0,
        name: "安静",
        role: "老板 · 总负责人",
        color: "#24584a",
        status: bossDeveloping ? "busy" : discussing ? "meeting" : "idle",
        isBoss: true,
        kind: "boss",
        deskIndex: -1,
      },
    ];
    for (const m of members) {
      const kind = stationKind(m.name);
      list.push({
        id: m.id,
        name: m.name,
        role: m.role ?? "员工",
        color: m.color,
        status: m.status,
        isBoss: false,
        kind,
        deskIndex: kind === "desk" ? deskCount++ : -1,
      });
    }
    return list;
  }, [members, bossDeveloping, discussing]);

  const propsRef = useRef(props);
  propsRef.current = props;
  const peopleRef = useRef(people);
  peopleRef.current = people;
  const compiledAnnex=props.worldExpansion?.compiled;
  const cardroom=useCardroom(props.cardroomRpc,props.worldActive&&props.worldId==="y2-office"&&!!props.cardroomRpc&&props.autonomyOwner===true&&((props.activeExpansion?.revision??0)>0||!!compiledAnnex));
  const cardroomOpen=roundOpen(cardroom.round);
  const [cardroomSeat,setCardroomSeat]=useState<string|null>(null);
  const cardroomSeatUi=useRef<string|null>(null);
  const [cardroomProgress,setCardroomProgress]=useState<{seated:number;total:number;detail:string}|null>(null);
  const flagsRef = useRef({ bossDeveloping, discussing, musicPlaying: !!musicPlaying, paused: !!paused });
  flagsRef.current = { bossDeveloping, discussing, musicPlaying: !!musicPlaying, paused: !!paused||!props.worldActive||cardroomOpen };
  const stickRef=useRef<MotionVector>({right:0,forward:0});
  const controlledIdRef = useRef(controlledId);
  controlledIdRef.current = controlledId;
  const controlledPerson = people.find((p) => p.id === controlledId) ?? people[0];

  // Each runtime owns exactly one world for its entire lifetime.
  const mapId=props.worldId;
  const map=props.worldExpansion?.map??getMapPlugin(mapId);
  const [mapMenuOpen,setMapMenuOpen]=useState(false);
  const [qualityMenuOpen,setQualityMenuOpen]=useState(false);
  const [qualityInfo,setQualityInfo]=useState("");
  const [hudPanel,setHudPanel]=useState<"info"|"help"|null>(null);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [joystickVisible,setJoystickVisible]=useState(()=>{try{return localStorage.getItem("y2-office-joystick-visible-v1")==="on";}catch{return false;}});
  useEffect(()=>{if(props.worldActive)try{setJoystickVisible(localStorage.getItem("y2-office-joystick-visible-v1")==="on");}catch{}},[props.worldActive]);
  function toggleJoystick(){const next=!joystickVisible;setJoystickVisible(next);try{localStorage.setItem("y2-office-joystick-visible-v1",next?"on":"off");}catch{}}
  const [gymContext,setGymContext]=useState(false);
  const gymContextRef=useRef(false);
  const hudId=useId();
  const settingsButton=useRef<HTMLButtonElement>(null);
  const infoButton=useRef<HTMLButtonElement>(null),helpButton=useRef<HTMLButtonElement>(null);
  const mapButton=useRef<HTMLButtonElement>(null),qualityButton=useRef<HTMLButtonElement>(null);
  function toggleHud(panel:"info"|"help") {
    setMapMenuOpen(false);setQualityMenuOpen(false);
    setHudPanel(open=>open===panel?null:panel);
  }
  function closeHud(refocus=false){
    if(refocus){const button=hudPanel==="info"?infoButton.current:hudPanel==="help"?helpButton.current:mapMenuOpen?mapButton.current:qualityMenuOpen?qualityButton.current:settingsButton.current;button?.focus({preventScroll:true});}
    setHudPanel(null);setMapMenuOpen(false);setQualityMenuOpen(false);
  }
  function closeSettings(){
    closeHud();setSettingsOpen(false);settingsButton.current?.focus({preventScroll:true});
  }
  const mapSwitchNotice=props.mapNotice;

  // Camera mode: resume last time's view for this map; third-person
  // by default for the owner.
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    const saved = loadSavedSceneState(mapId);
    return initialCameraMode(canControlBoss,props.initialView,saved.viewMode,saved.viewVersion);
  });
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  useEffect(()=>{if(props.worldActive)propsRef.current.onViewChange(viewMode);},[viewMode,props.worldActive]);
  const [floorFocus,setFloorFocus]=useState<FloorFocus>(()=>{
    const saved=loadSavedSceneState(mapId);
    return map.floors>1&&(saved.viewVersion??0)>=3&&(saved.god?.focus==="0"||saved.god?.focus==="1")?saved.god.focus:"all";
  });
  const floorFocusRef = useRef(floorFocus);
  floorFocusRef.current = floorFocus;
  const [controlledFloor,setControlledFloor]=useState<ActorFloor>("0");
  // Controlled person free-roaming (nobody driving) vs under the hand.
  const [controlledAuto, setControlledAuto] = useState(true);
  const [navigationNotice,setNavigationNotice]=useState<{text:string;at:number}|null>(null);
  const [loungerUi,setLoungerUi]=useState<{phase:LoungerPhase|"approaching";exiting:boolean}|null>(null);
  useEffect(()=>{
    if(!navigationNotice)return;
    const timer=window.setTimeout(()=>setNavigationNotice(null),3000);
    return ()=>window.clearTimeout(timer);
  },[navigationNotice]);
  const [dialogue, setDialogue] = useState<DialogueState | null>(null);
  const dialogueRef = useRef<DialogueState | null>(null);
  dialogueRef.current = dialogue;
  const dialogueRequestRef=useRef<AbortController|null>(null);
  const abortDialogueRequest=()=>{const active=dialogueRequestRef.current;dialogueRequestRef.current=null;active?.abort();};
  useEffect(()=>()=>dialogueRequestRef.current?.abort(),[]);
  const [dialogueText, setDialogueText] = useState("");

  const wrapRef = useRef<HTMLDivElement>(null);
  const bubbleRefs = useRef(new Map<string, HTMLButtonElement>());
  const [webglError, setWebglError] = useState(false);
  const [webglErrorDetail, setWebglErrorDetail] = useState("");
  const contextRetryRef = useRef({ count: 0, windowStart: 0 });
  const [sceneReady, setSceneReady] = useState(false);
  const [playable,setPlayable]=useState(false);
  const roleRetryRef=useRef<(()=>void)|null>(null);
  const [sceneEpoch, setSceneEpoch] = useState(0);
  // Building + character model loading, with real progress: a bare
  // "加载中…" once left the owner staring at a pill with no end.
  const [loadStatus, setLoadStatus] = useState<{
    stage: "building" | "people" | "ready" | "degraded" | "failed";
    detail?: string;
    loaded: number;
    total: number;
    attempt: number;
    resourceDetail?:string;
    packageSummary?:string;
    resourceBytes?:{loaded:number;total:number};
  }>({ stage: "building", loaded: 0, total: 0, attempt: 1 });
  useEffect(()=>{
    if(loadStatus.stage!=="ready"||!loadStatus.packageSummary)return;
    const timer=window.setTimeout(()=>setLoadStatus(previous=>previous.stage==="ready"?{...previous,packageSummary:undefined}:previous),4000);
    return ()=>window.clearTimeout(timer);
  },[loadStatus.stage,loadStatus.packageSummary]);
  const [zoneName, setZoneName] = useState("");

  // Scene API the React layer calls (mode switches, dialogue, jumps).
  const sceneApiRef = useRef<{
    setMode: (mode: ViewMode) => void;
    switchPerson: (personId: number) => void;
    setFloorFocus: (focus: FloorFocus) => void;
    fitFloor:()=>void;
    cardroomOverview:()=>void;
    gymOverview:()=>void;
    gymRoom:()=>void;
    gymEntrance:()=>void;
    gymExercise:(activity:GymActivity)=>void;
    gymBench:()=>void;
    gymInvite:()=>void;
    cardroomEntrance:()=>void;
    cardroomSit:(game:CardroomGame)=>void;
    cardroomSelectedSeat:()=>string|null;
    focusActorFloor:()=>void;
    overview: () => void;
    focusPerson: () => void;
    setCameraLock:(locked:boolean)=>void;
    resumePatrol:()=>void;
    changeMap:(id:string)=>void;
    leaveLounger:()=>void;
    deferLoungerDialogue:(id:number)=>boolean;
    openDialogue: (memberId: number) => void;
    closeDialogue: () => void;
    showBubble: (personId: number, text: string) => void;
  } | null>(null);

  // Speech bubbles: pop once when a new speech arrives, never replay.
  const seenSpeech = useRef<Set<string> | null>(null);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const bubblesRef = useRef<Bubble[]>([]);
  bubblesRef.current = bubbles;
  useEffect(() => {
    if (!speeches) return;
    if (seenSpeech.current === null) {
      seenSpeech.current = new Set(
        Object.values(speeches)
          .filter(Boolean)
          .map((s) => (s as SceneSpeech).id),
      );
      return;
    }
    for (const [idStr, speech] of Object.entries(speeches)) {
      if (!speech || seenSpeech.current.has(speech.id)) continue;
      seenSpeech.current.add(speech.id);
      const personId = Number(idStr);
      setBubbles((prev) => [
        ...prev.filter((b) => b.personId !== personId),
        { personId, speech },
      ]);
      window.setTimeout(() => {
        setBubbles((prev) => prev.filter((b) => b.speech.id !== speech.id));
      }, 8000);
    }
  }, [speeches]);
  useEffect(()=>{
    if(!props.autonomyOwner)setBubbles(prev=>prev.filter(b=>!b.speech.id.startsWith("autonomy-")));
  },[props.autonomyOwner]);

  useEffect(() => {
    if (sceneReady) return;
    const timer = window.setTimeout(() => setSceneReady(true), 3_000);
    return () => window.clearTimeout(timer);
  }, [sceneReady, sceneEpoch]);

  const openPersonDetail = (personId: number) => {
    setBubbles((prev) => prev.filter((b) => !(b.personId === personId && b.react)));
    const p = propsRef.current;
    if (personId === 0) p.onBossClick?.();
    else {
      const member = p.members.find((m) => m.id === personId);
      if (member) p.onSelectMember(member);
    }
  };

  const showLocalBubble = (personId: number, text: string, ms = 5200) => {
    const id = `local-${personId}-${Date.now()}`;
    setBubbles((prev) => [
      ...prev.filter((b) => b.personId !== personId),
      { personId, react: true, speech: { id, text, kindLabel: "对话", at: Date.now() } },
    ]);
    window.setTimeout(() => {
      setBubbles((prev) => prev.filter((b) => b.speech.id !== id));
    }, ms);
  };

  const openDialogue = (memberId: number) => {
    if(sceneApiRef.current?.deferLoungerDialogue(memberId))return;
    if(dialogueRef.current?.memberId!==memberId)abortDialogueRequest();
    setDialogue((prev) =>
      prev?.memberId === memberId
        ? prev
        : { memberId, messages: [], sending: false, error: "", relayedNote: false },
    );
    setDialogueText("");
    sceneApiRef.current?.openDialogue(memberId);
  };
  const closeDialogue = () => {
    abortDialogueRequest();
    setDialogue(null);
    setDialogueText("");
    sceneApiRef.current?.closeDialogue();
  };

  const sendDialogue = async (raw: string) => {
    const text = raw.trim();
    const current = dialogueRef.current;
    if (!text || !current || current.sending || dialogueRequestRef.current || propsRef.current.canControlBoss===false) return;
    const request=new AbortController();dialogueRequestRef.current=request;
    const memberId = current.memberId;
    const history = current.messages.slice(-12);
    setDialogue({
      ...current,
      messages: [...current.messages, { from: "boss", text }],
      sending: true,
      error: "",
    });
    setDialogueText("");
    try {
      const handler = propsRef.current.onEncounterChat;
      if (!handler) throw new Error("对话还没接通，稍后再试。");
      const result = await handler(memberId, text, history, {
        name: map.name,
        background: map.background,
        controlledName:
          peopleRef.current.find((p) => p.id === controlledIdRef.current)?.name ?? "安静",
        signal:request.signal,
      });
      if(request.signal.aborted||dialogueRequestRef.current!==request||dialogueRef.current?.memberId!==memberId||!(propsRef.current.canControlBoss??true))return;
      if(result.identityVerified!==true||typeof result.reply!=="string"||!result.reply.trim())throw new Error("回复未通过本人身份核验，已拒绝显示。");
      setDialogue((prev) =>
        prev && prev.memberId === memberId
          ? {
              ...prev,
              messages: [...prev.messages, { from: "member", text: result.reply }],
              sending: false,
              relayedNote: prev.relayedNote || result.relayed,
            }
          : prev,
      );
      showLocalBubble(memberId, result.reply, 6500);
    } catch (err) {
      if(request.signal.aborted||dialogueRequestRef.current!==request||!(propsRef.current.canControlBoss??true))return;
      setDialogue((prev) =>
        prev && prev.memberId === memberId
          ? {
              ...prev,
              sending: false,
              error: err instanceof Error && err.message ? err.message : "没发出去，再试一次。",
            }
          : prev,
      );
    }finally{if(dialogueRequestRef.current===request)dialogueRequestRef.current=null;}
  };

  const switchMode = (mode: ViewMode) => {
    if (mode === viewModeRef.current) return;
    setViewMode(mode);
    viewModeRef.current = mode;
    if (mode === "god") closeDialogue();
    sceneApiRef.current?.setMode(mode);
  };
  const syncFloorFocus = (focus: FloorFocus) => {
    floorFocusRef.current = focus;
    setFloorFocus(focus);
  };
  const switchFloorFocus = (focus: FloorFocus) => {
    if(sceneApiRef.current)sceneApiRef.current.setFloorFocus(focus);
    else syncFloorFocus(focus);
  };
  const switchMap = (id:string) => {
    setMapMenuOpen(false);
    if(!propsRef.current.worldActive)return;
    if(sceneApiRef.current)sceneApiRef.current.changeMap(id);
    else propsRef.current.onMapRequest(id);
  };

  // UI callbacks the scene closure calls; kept in a ref so the scene
  // never captures stale setState wrappers.
  const uiRef = useRef({
    setControlledAuto,
    setNavigationNotice,
    setLoungerUi,
    setZoneName,
    setLoadStatus,
    openDialogue,
    closeDialogue,
    showLocalBubble,
    openPersonDetail,
    setFloorFocus: syncFloorFocus,
    setControlledFloor,
  });
  uiRef.current = {
    setControlledAuto,
    setNavigationNotice,
    setLoungerUi,
    setZoneName,
    setLoadStatus,
    openDialogue,
    closeDialogue,
    showLocalBubble,
    openPersonDetail,
    setFloorFocus: syncFloorFocus,
    setControlledFloor,
  };

  const rosterKey = people.map((p) => `${p.id}:${p.name}:${p.color}`).join("|");

  // The avatar menu hands over control only; the world camera stays put.
  const controlledMountedRef = useRef(false);
  useEffect(() => {
    if (!controlledMountedRef.current) {
      controlledMountedRef.current = true;
      return;
    }
    if (!canControlBoss) return;
    const round=cardroom.roundRef.current;
    if(roundOpen(round)&&round!.actorId!==controlledId){propsRef.current.onControlledChange?.(round!.actorId);return;}
    if (dialogueRef.current) closeDialogue();
    sceneApiRef.current?.switchPerson(controlledId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controlledId]);
  useEffect(()=>{if(!canControlBoss&&dialogueRef.current)closeDialogue();},[canControlBoss]);

  useEffect(() => {
    const live: {
      renderer: THREE.WebGLRenderer | null;
      canvas: HTMLCanvasElement | null;
    } = { renderer: null, canvas: null };
    try {
      return buildOfficeScene();
    } catch (err) {
      try {
        live.renderer?.forceContextLoss();
      } catch {
        // Context already gone; nothing to free.
      }
      live.canvas?.remove();
      const reason=err instanceof Error ? err.message : String(err);
      propsRef.current.onWorldFailure(reason);
      setWebglErrorDetail(reason);
      setWebglError(true);
      finishStartup("application-error");
      setSceneReady(true);
      return undefined;
    }

    function buildOfficeScene() {
      const wrap = wrapRef.current;
      if (!wrap) return undefined;
      let disposed = false;
      setLoungerUi(null);
      const perf=new PerformanceProbe(gamePerfEnabled(window.location.search));
      let worldAssetsReady=false,worldReported=false,worldPlayable=false,mapPrepared=false;
      let firstPlayableWake:(()=>void)|undefined;
      setPlayable(false);roleRetryRef.current=null;
      const failWorld=(reason:string)=>{if(!disposed){worldAssetsReady=false;propsRef.current.onWorldFailure(reason);
        if(propsRef.current.worldActive&&!worldPlayable)finishStartup("application-error");}};
      const mapPlugin: OfficeMapPlugin = propsRef.current.worldExpansion?.map??getMapPlugin(mapId);
      const manifest = pluginRegistry.get(mapPlugin.id);
      if (!manifest || manifest.kind !== "map") throw new Error("地图插件未注册");
      const FH = mapPlugin.floorHeight;
      // UI may request an incoming mode before its safe, covered placement.
      // Physics, visibility and picking always use the actually displayed mode.
      let cameraMode=viewModeRef.current;
      let displayedFloorFocus=floorFocusRef.current;
      let lastActorFloor:ActorFloor|undefined;
      const roster = peopleRef.current;
      const reducedMotion=window.matchMedia("(prefers-reduced-motion: reduce)");
      let reduced=reducedMotion.matches;
      // Existing journeys may finish, but the preference is checked for
      // subsequent voluntary wandering, including after a live change.
      const onReducedMotionChanged=()=>{reduced=reducedMotion.matches;};
      uiRef.current.setLoadStatus({ stage: "building", loaded: 0, total: 0, attempt: 1 });
      if(propsRef.current.worldActive)showStartup("正在准备当前地图","仅装载当前地图的必要资源。");
      uiRef.current.setControlledAuto(true);

      let seed = 824472;
      const rng = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      const makeCanvas = () => {
        const c = document.createElement("canvas");
        c.setAttribute("tabindex", "0");
        c.setAttribute(
          "aria-label",
          `${mapPlugin.name}：FPS第一人称视角（可切第三人称），点击可行走地面或WASD走动，拖动转镜头，走到任何人面前按E对话；上帝视角左键/单指360°环绕、右键/双指平移、滚轮/捏合缩放。底部头像展开后选择操作人物，锁定时平滑定位，空格跳跃，F键做动作。点击人物打招呼，再点看详情。`,
        );
        c.className = "absolute inset-0 h-full w-full touch-none outline-none";
        c.style.cursor = "grab";
        return c;
      };

      // Fresh canvas per attempt: a failed getContext locks that
      // canvas to the failed mode, so weaker retries on it always
      // return null (that once made capable Macs look no-WebGL).
      const rendererAttempts: Omit<THREE.WebGLRendererParameters, "canvas">[] = [
        { antialias: true, alpha: false, stencil: false },
        { antialias: true, alpha: false, stencil: false, powerPreference: "high-performance" },
        { antialias: false, alpha: false, powerPreference: "low-power" },
        { antialias: false, alpha: true, powerPreference: "low-power" },
      ];
      let created: THREE.WebGLRenderer | null = null;
      let canvas = makeCanvas();
      let lastCreateError: unknown = null;
      for (const params of rendererAttempts) {
        const attemptCanvas = makeCanvas();
        try {
          created = new THREE.WebGLRenderer({ canvas: attemptCanvas, ...params });
          canvas = attemptCanvas;
          break;
        } catch (err) {
          lastCreateError = err;
          attemptCanvas.remove();
          created = null;
        }
      }
      if (!created) {
        const reason=lastCreateError instanceof Error ? lastCreateError.message : "WebGL 上下文创建失败";
        failWorld(reason);setWebglErrorDetail(reason);
        setWebglError(true);
        setSceneReady(true);
        return undefined;
      }
      const renderer: THREE.WebGLRenderer = created;
      live.renderer = renderer;
      live.canvas = canvas;
      wrap.prepend(canvas);
      setWebglError(false);
      setWebglErrorDetail("");

      let contextRetryTimer = 0;
      const onContextLost = (e: Event) => {
        e.preventDefault();
        if (disposed) return;
        failWorld("WebGL 上下文丢失");
        if(!propsRef.current.worldActive)return;
        if(propsRef.current.qualityMode!=="auto")propsRef.current.onQualityGuard("高画质下 WebGL 上下文丢失，已切回自动；可重试3D场景");
        const now = Date.now();
        const retry = contextRetryRef.current;
        if (now - retry.windowStart > 60_000) {
          retry.windowStart = now;
          retry.count = 0;
        }
        if (retry.count < 3) {
          retry.count += 1;
          setSceneReady(false);
          contextRetryTimer = window.setTimeout(() => {
            if (!disposed) setSceneEpoch((n) => n + 1);
          }, 700);
          return;
        }
        setWebglErrorDetail("WebGL 上下文反复丢失（显卡切换或驱动重置）");
        setWebglError(true);
        setSceneReady(true);
      };
      canvas.addEventListener("webglcontextlost", onContextLost);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(mapPlugin.environment.background);
      // Both source maps ship fog-free; fog washed the office white.
      const fogDensity = mapPlugin.environment.fogDensity ?? 0;
      scene.fog =
        fogDensity > 0 ? new THREE.FogExp2(mapPlugin.environment.fog, fogDensity) : null;
      const cam = new THREE.PerspectiveCamera(60, 1, 0.2, 160);
      const tableView=new CardroomTable(scene);
      let annexEnvelope:THREE.Object3D|undefined,tableCut=false;
      const doorIds:ExpansionPortalId[]=compiledAnnex?(compiledAnnex.hasGym?["cardroom","gym"]:["cardroom"]):[];
      const doorBounds=(id:ExpansionPortalId)=>id==="gym"?gymFence.portal:expansionFence.doorway;
      const doorCenter=(id:ExpansionPortalId)=>{const b=doorBounds(id);return {x:(b.x0+b.x1)/2,z:(b.z0+b.z1)/2};};
      const doorController=new DoorController(doorIds.map(id=>({id,center:doorCenter(id),axis:"z",floor:0,
        halfWidth:(doorBounds(id).x1-doorBounds(id).x0)/2,swingSide:1,sweepDepth:id==="gym"?1.1:1.1,
        clearance:.44,approachDistance:1.7})));
      const doorVisuals=new Map<ExpansionPortalId,ExpansionPortalVisual>(),dynamicDoorMeshes=new Set<THREE.Object3D>();
      const profileDoorDetection=new URLSearchParams(window.location.search).has("doorAudit");
      const doorOccluders=new DoorOcclusionCandidates(doorVisuals),appendDoorCandidates=doorOccluders.appendCandidatesInto.bind(doorOccluders),expandDoorHit=doorOccluders.expandHitInto.bind(doorOccluders);
      const doorSourceMaterials=new Map<THREE.Mesh,THREE.Material|THREE.Material[]>();
      const doorWaiting=new Set<number>(),doorGestureActors=new Set<number>(),doorLastProgress=new Map<ExpansionPortalId,number>();
      const doorStats={blocked:0,passes:0,closedCrossings:0,recent:[] as {id:ExpansionPortalId;actor:number;open:boolean;fromZ:number;toZ:number}[]};
      function doorActor(a:Actor){return {id:a.person.id,x:a.root.position.x,z:a.root.position.z,floor:Math.round(a.root.position.y/FH)};}
      function doorBlocks(a:Actor,x:number,z:number){
        if(!doorIds.length||Math.abs(a.root.position.y)>.18)return false;
        const from=doorActor(a),blocked=doorController.blocksMove(from,x,z,BODY_R);
        if(blocked){doorWaiting.add(from.id);doorStats.blocked++;
          const id=doorIds.find(id=>{const c=doorCenter(id),b=doorBounds(id);return Math.abs(from.x-c.x)<(b.x1-b.x0)/2+.27&&Math.abs(from.z-c.z)<1.8;});
          if(id){const c=doorCenter(id);a.heading=Math.atan2(c.x-from.x,c.z-from.z);}
        }
        return blocked;
      }
      function recordDoorPass(a:Actor,x:number,z:number){
        if(!doorIds.length||Math.abs(a.root.position.y)>.18)return;
        const p=a.root.position;
        for(const id of doorIds){const c=doorCenter(id),b=doorBounds(id);
          if((p.z<c.z&&z>=c.z||p.z>c.z&&z<=c.z)&&Math.abs(z-p.z)>1e-7){
            const t=(c.z-p.z)/(z-p.z),xx=p.x+(x-p.x)*t;
            if(xx>b.x0&&xx<b.x1){doorStats.passes++;const open=doorController.get(id).passable;if(!open)doorStats.closedCrossings++;
              doorStats.recent.push({id,actor:a.person.id,open,fromZ:p.z,toZ:z});if(doorStats.recent.length>32)doorStats.recent.shift();}
          }
        }
      }
      function stepDoors(dt:number){
        doorWaiting.clear();doorGestureActors.clear();
        if(!doorIds.length)return;
        doorController.step(dt,actors.map(doorActor));
        for(const id of doorIds){
          const state=doorController.get(id);state.gestureActors.forEach(a=>doorGestureActors.add(a));
          if(doorLastProgress.get(id)!==state.progress){doorVisuals.get(id)?.setOpenness(state.progress);
            doorLastProgress.set(id,state.progress);renderer.shadowMap.needsUpdate=true;}
        }
      }
      let tableRevealAt=0;
      cam.rotation.order = "YXZ";
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = mapPlugin.environment.exposure;
      const smallScreen = wrap.clientWidth < 820;
      // Web consistency: a desktop-size canvas on a software
      // renderer (SwiftShader/llvmpipe, some webviews) saturates the
      // main thread at full pixel ratio + shadows + unlimited fps,
      // so web showed nothing while the phone (shadows off, 30fps)
      // rendered. Detect it and use the phone quality profile.
      let softwareRenderer = false;
      try {
        const gl = renderer.getContext();
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        const name = ext
          ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? "")
          : "";
        softwareRenderer = /swiftshader|llvmpipe|software|basic render/i.test(name);
      } catch {
        // Keep the normal profile.
      }
      const lightProfile = smallScreen || softwareRenderer;
      const gl=renderer.getContext();
      const nativeAA=readNativeAA(gl);
      const coverageMaterials=new Set<THREE.Material>();
      canvas.dataset.aaContext=nativeAA.antialias===null?"unknown":String(nativeAA.antialias);
      canvas.dataset.aaSamples=nativeAA.samples===null?"unknown":String(nativeAA.samples);
      canvas.dataset.aaCoverageMaterials="0";
      const maxBufferDimension=Math.min(renderer.capabilities.maxTextureSize,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number);
      let appliedQuality=propsRef.current.worldActive?propsRef.current.qualityMode:"auto";
      const makeProfile=(w:number,h:number)=>qualityProfile(w,h,window.devicePixelRatio,softwareRenderer,mapPlugin.environment.pixelRatioCap??1.4,appliedQuality,maxBufferDimension,nativeAA);
      const anisotropy=()=>textureAnisotropy(appliedQuality,softwareRenderer,smallScreen,renderer.capabilities.getMaxAnisotropy());
      let profile = makeProfile(wrap.clientWidth,wrap.clientHeight);
      let basePixelRatio = profile.ratio;
      let pixelRatio = basePixelRatio;
      renderer.setPixelRatio(pixelRatio);
      renderer.shadowMap.enabled = profile.shadows;
      renderer.shadowMap.type =
        mapPlugin.environment.shadowType === "soft"
          ? THREE.PCFSoftShadowMap
          : THREE.PCFShadowMap;
      renderer.shadowMap.autoUpdate = false;

      // Soft studio reflections, assigned only to people and metal
      // building materials: scene.environment would make every PBR
      // fragment sample the env map (the frame-cost killer on phone
      // GPUs and software renderers).
      let envTex: THREE.Texture | null = null;
      let envTarget: THREE.WebGLRenderTarget | null = null;
      try {
        // Software WebGL spends too long on PMREM generation before the first frame.
        if (!softwareRenderer) {
          const pmrem = new THREE.PMREMGenerator(renderer);
          const studio = new RoomEnvironment();
          try { envTarget = pmrem.fromScene(studio,0.04); envTex=envTarget.texture; }
          finally { disposeObjectTrees([studio]); pmrem.dispose(); }
        }
      } catch {
        // No env map: hemisphere + sun still light the room.
      }
      const env = mapPlugin.environment;
      scene.add(
        new THREE.HemisphereLight(env.hemisphere.sky, env.hemisphere.ground, env.hemisphere.intensity),
      );
      const sun = new THREE.DirectionalLight(env.sun.color, env.sun.intensity);
      sun.position.set(...env.sun.position);
      sun.castShadow = !lightProfile;
      const shadowSize = 1024;
      sun.shadow.mapSize.set(shadowSize, shadowSize);
      const shadowExtent = env.shadowExtent ?? 12;
      Object.assign(sun.shadow.camera, {
        left: -shadowExtent,
        right: shadowExtent,
        top: shadowExtent,
        bottom: -shadowExtent,
        near: 0.4,
        far: env.shadowFar ?? 48,
      });
      sun.shadow.normalBias = 0.03;
      sun.shadow.bias = -0.0004;
      sun.shadow.radius = 4;
      sun.target.position.set(...(env.sunTarget ?? [0, 0, 0]));
      scene.add(sun, sun.target);
      const fill = new THREE.DirectionalLight(env.fill.color, env.fill.intensity);
      fill.position.set(...env.fill.position);
      scene.add(fill);

      // Outdoor sky dome + ocean disc (island), rebuilt from the
      // source HTML's skyGroup: visible in third-person, hidden in
      // god view. Without it the island floated on a flat colour.
      const skyGroup = new THREE.Group();
      if (env.sky) {
        const skyCanvas = document.createElement("canvas");
        skyCanvas.width = 1024;
        skyCanvas.height = 512;
        const sg = skyCanvas.getContext("2d");
        if (sg) {
          const grad = sg.createLinearGradient(0, 0, 0, 512);
          grad.addColorStop(0, env.sky.stops[0]);
          grad.addColorStop(0.42, env.sky.stops[1]);
          grad.addColorStop(0.55, env.sky.stops[2]);
          grad.addColorStop(1, env.sky.stops[3]);
          sg.fillStyle = grad;
          sg.fillRect(0, 0, 1024, 512);
        }
        const skyTex = new THREE.CanvasTexture(skyCanvas);
        skyTex.colorSpace = THREE.SRGBColorSpace;
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(68, 48, 24),
          new THREE.MeshBasicMaterial({
            map: skyTex,
            side: THREE.BackSide,
            depthWrite: false,
            toneMapped: false,
            fog: false,
          }),
        );
        skyGroup.add(dome);
        if (env.sky.ocean) {
          const oceanCanvas = document.createElement("canvas");
          oceanCanvas.width = oceanCanvas.height = 512;
          const og = oceanCanvas.getContext("2d");
          if (og) {
            const grad = og.createRadialGradient(256, 256, 28, 256, 256, 256);
            grad.addColorStop(0, "#58B4C6");
            grad.addColorStop(0.7, "#87C9D1");
            grad.addColorStop(1, "#C1E0DD");
            og.fillStyle = grad;
            og.fillRect(0, 0, 512, 512);
          }
          const oceanTex = new THREE.CanvasTexture(oceanCanvas);
          oceanTex.colorSpace = THREE.SRGBColorSpace;
          const ocean = new THREE.Mesh(
            new THREE.PlaneGeometry(120, 120),
            new THREE.MeshBasicMaterial({ map: oceanTex, toneMapped: false, fog: false }),
          );
          ocean.rotation.x = -PI / 2;
          ocean.position.y = env.sky.oceanY ?? -0.34;
          skyGroup.add(ocean);
        }
      }
      const surroundingsEnabled = resolveSurroundingsEnabled(window.location.search);
      let surroundings: MapSurroundings | null = null;
      let godUnderView=false;
      let surroundingsTimer: number | null = null;
      let themeObserver: MutationObserver | null = null;
      const applySurroundingsTheme = () => {
        if (!surroundingsEnabled) return;
        const theme = resolveSceneTheme(document.documentElement.dataset.officeTheme);
        const atm = getThemeAtmosphere(mapPlugin.id, theme);
        scene.background = new THREE.Color(atm.background);
        scene.fog = new THREE.FogExp2(atm.fogColor, atm.fogDensity);
        surroundings?.applyTheme(theme);
      };
      const scheduleSurroundingsMount = () => {
        if (!surroundingsEnabled || surroundings || surroundingsTimer !== null) return;
        surroundingsTimer = window.setTimeout(() => {
          surroundingsTimer = null;
          if (disposed || surroundings) return;
          const theme = resolveSceneTheme(document.documentElement.dataset.officeTheme);
          surroundings = new MapSurroundings({
            mapId: mapPlugin.id,
            bounds: { x0: bnd.x0, x1: bnd.x1, z0: bnd.z0, z1: bnd.z1 },
            oceanY: env.sky?.oceanY,
            theme,
          });
          scene.add(surroundings.group);
          surroundings.setUnderView(godUnderView);
          applySurroundingsTheme();
          const b = surroundings.getBudget();
          canvas.dataset.surroundingsEnabled = "true";
          canvas.dataset.surroundingsDrawCalls = String(b.drawCalls);
          canvas.dataset.surroundingsTriangles = String(b.triangles);
          if (typeof MutationObserver !== "undefined" && !themeObserver) {
            themeObserver = new MutationObserver(() => applySurroundingsTheme());
            themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-office-theme"] });
          }
        }, 0);
      };
      canvas.dataset.surroundingsEnabled = String(surroundingsEnabled);
      canvas.dataset.surroundingsDrawCalls = "0";
      const streamingEnabled = resolveStreamingEnabled(window.location.search);
      const assetStreamer = streamingEnabled ? new AssetStreamer({ enabled: true, isMobile: lightProfile }) : null;
      canvas.dataset.streamingEnabled = String(streamingEnabled);
      canvas.dataset.streamingMaxConcurrency = String(assetStreamer ? assetStreamer.maxConcurrency : 0);
      skyGroup.visible = surroundingsEnabled ? true : cameraMode !== "god";
      scene.add(skyGroup);

      // ---------------------------------------------------------- collision
      type Pt = [number, number];
      const {bodyRadius:BODY_R,navRadius:NAV_R,rectIndex,circleIndex,free} =
        createNavigation(mapPlugin,perf.enabled);
      // Manual-control ground: returns the floor height at (x, z) given
      // where you are now, or null when blocked. Stairs only enter at
      // a landing or from the ramp itself; side edges are guarded.
      const walkHeight=(floor:number,x:number,z:number)=>walkSurfaceHeight(mapPlugin.walkSupport,FH,floor,x,z);
      const groundFor=(x:number,z:number,from:{x:number;y:number;z:number},ignore:Pt[]=[]) =>
        nextWalkSurface(mapPlugin.stair,FH,mapPlugin.floors,from,x,z,(floor,nx,nz)=>free(floor,nx,nz,BODY_R,ignore),mapPlugin.walkSupport);

      // ---------------------------------------------------------- nav graph
      // Grid per floor + a ramp chain up the stair centreline. Route
      // endpoints must land in the main connected component, so nobody
      // gets trapped in a furniture pocket and teleports out.
      const STEP = 0.26;
      const bnd = mapPlugin.bounds;
      const NX = Math.max(2, Math.floor((bnd.x1 - bnd.x0 - 0.4) / STEP) + 1);
      const NZ = Math.max(2, Math.floor((bnd.z1 - bnd.z0 - 0.4) / STEP) + 1);
      const gridX = (i: number) => bnd.x0 + 0.2 + i * STEP;
      const gridZ = (j: number) => bnd.z0 + 0.2 + j * STEP;
      interface NavNode {
        x: number;
        y: number;
        z: number;
        floor: number;
        ramp: boolean;
      }
      const nodes: NavNode[] = [];
      const nodeIndex = (floor: number, i: number, j: number) => floor * NX * NZ + j * NX + i;
      for (let floor = 0; floor < mapPlugin.floors; floor++)
        for (let j = 0; j < NZ; j++)
          for (let i = 0; i < NX; i++)
            nodes.push({ x: gridX(i), y: walkHeight(floor,gridX(i),gridZ(j)), z: gridZ(j), floor, ramp: false });
      const rampStart = nodes.length;
      if (mapPlugin.stair) {
        const s = mapPlugin.stair;
        const count = Math.max(2, Math.ceil((s.zBottom - s.zTop) / 0.38));
        for (let k = 0; k <= count; k++) {
          const z = s.zBottom + 0.32 + ((s.zTop - 0.32 - (s.zBottom + 0.32)) * k) / count;
          const y=stairHeight(s,FH,z);
          nodes.push({ x: s.centerX, y, z, floor: y > FH / 2 ? 1 : 0, ramp: true });
        }
      }
      const legal = nodes.map((n) => n.ramp || free(n.floor, n.x, n.z, NAV_R));
      const landingLink=(ramp:NavNode,grid:NavNode)=>{
        const s=mapPlugin.stair;
        return !!s&&grid.floor===ramp.floor&&stairLane(s,grid.x)&&
          (ramp.floor===0?grid.z>=s.zBottom:grid.z<=s.zTop)&&Math.hypot(grid.x-ramp.x,grid.z-ramp.z)<.85;
      };
      const computeNeighbours = (idx: number): number[] => {
        const n = nodes[idx];
        if (!n) return [];
        const out: number[] = [];
        if (n.ramp) {
          if (idx > rampStart) out.push(idx - 1);
          if (idx < nodes.length - 1) out.push(idx + 1);
          // Ramp ends connect to nearby legal grid nodes on their floor.
          const atEnd = idx === rampStart || idx === nodes.length - 1;
          if (atEnd) {
            for (let k = 0; k < rampStart; k++) {
              const g = nodes[k];
              if (!g || !legal[k] || g.floor !== n.floor) continue;
              if (landingLink(n,g)) out.push(k);
            }
          }
          return out;
        }
        const i = Math.round((n.x - bnd.x0 - 0.2) / STEP);
        const j = Math.round((n.z - bnd.z0 - 0.2) / STEP);
        for (const [h, v] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as [number, number][]) {
          const ti = i + h;
          const tj = j + v;
          if (ti < 0 || tj < 0 || ti >= NX || tj >= NZ) continue;
          const k = nodeIndex(n.floor, ti, tj);
          if (!legal[k]) continue;
          if (h && v && (!legal[nodeIndex(n.floor, i + h, j)] || !legal[nodeIndex(n.floor, i, j + v)]))
            continue;
          out.push(k);
        }
        // Landing grid nodes connect onto the ramp ends.
        if (mapPlugin.stair && nodes.length > rampStart) {
          for (const end of [rampStart, nodes.length - 1]) {
            const g = nodes[end];
            if (g&&landingLink(g,n)) out.push(end);
          }
        }
        return out;
      };
      // Graph geometry is static for the lifetime of this world.
      // Cache exactly the same ordered neighbours used by DFS and A*.
      const adjacency=nodes.map((_,idx)=>legal[idx]?computeNeighbours(idx):[]);
      const neighbours=(idx:number):readonly number[]=>adjacency[idx]??[];
      const adjacencyEdges=adjacency.reduce((n,a)=>n+a.length,0);
      const comp = new Int32Array(nodes.length).fill(-1);
      let mainComp = -1;
      {
        let compCount = 0;
        let mainSize = 0;
        for (let sIdx = 0; sIdx < nodes.length; sIdx++) {
          if (!legal[sIdx] || (comp[sIdx] ?? -1) >= 0) continue;
          const cid = compCount++;
          const stack = [sIdx];
          comp[sIdx] = cid;
          let size = 0;
          while (stack.length) {
            const cur = stack.pop() as number;
            size++;
            for (const k of neighbours(cur)) {
              if (!legal[k] || (comp[k] ?? -1) >= 0) continue;
              comp[k] = cid;
              stack.push(k);
            }
          }
          if (size > mainSize) {
            mainSize = size;
            mainComp = cid;
          }
        }
      }
      const nearestIndex=new NearestNavIndex(nodes.flatMap((n,index)=>legal[index]&&comp[index]===mainComp?[{x:n.x,y:n.y,z:n.z,floor:n.floor,index}]:[]),1.04,perf.enabled);
      function clearLine(
        floor: number,
        x: number,
        z: number,
        xx: number,
        zz: number,
        ignore: Pt[] = [],
        r = NAV_R,
      ) {
        const len = Math.hypot(xx - x, zz - z);
        const n = Math.max(1, Math.ceil(len / 0.09));
        for (let j = 1; j <= n; j++)
          if (!free(floor, x + ((xx - x) * j) / n, z + ((zz - z) * j) / n, r, ignore)) return false;
        return true;
      }
      function nearNode(x: number, y: number, z: number, floor: number, ignore: Pt[]): number {
        const cand=nearestIndex.nearest(x,y,z,floor,100);
        const stair=mapPlugin.stair;
        const onStair=!!stair&&stairLane(stair,x)&&stairInterior(stair,z)&&Math.abs(y-stairHeight(stair,FH,z))<=.24;
        for(const [,k] of cand){
          const n=nodes[k];if(!n)continue;
          if(n.ramp){
            if(onStair&&Math.hypot(n.x-x,n.z-z)<.85&&Math.abs(n.y-y)<=.4)return k;
            if(!onStair&&stair&&Math.abs(n.y-y)<.035&&
              (k===rampStart||k===nodes.length-1)&&clearLine(floor,x,z,n.x,n.z,ignore))return k;
            continue;
          }
          if(!onStair&&Math.abs(y-walkHeight(floor,x,z))<.05&&clearLine(floor,x,z,n.x,n.z,ignore))return k;
        }
        return -1;
      }
      type PathPt = [number, number, number];
      type WalkStation=MapStation&{walkY?:number};
      const stationY=(s:MapStation)=>((s as WalkStation).walkY??walkHeight(s.floor,s.x,s.z));
      function route(
        from: { x: number; y: number; z: number },
        to: MapStation,
        departureIgnore:Pt[]=[],
      ): PathPt[] {
        const toY=stationY(to);
        const fromFloor=clamp(Math.round(from.y/FH),0,mapPlugin.floors-1);
        const strictToRamp=Math.abs(toY-walkHeight(to.floor,to.x,to.z))>.035;
        const ignore: Pt[] = to.lounger ? [] : [
          [from.x, from.z],
          [to.x, to.z],
        ];
        const originIgnore=[...ignore,...departureIgnore];
        if(!strictToRamp&&fromFloor===to.floor&&(Math.abs(from.y-toY)<.035||!!mapPlugin.walkSupport&&Math.abs(from.y-walkHeight(fromFloor,from.x,from.z))<.035)){
          if (clearLine(to.floor, from.x, from.z, to.x, to.z, originIgnore)) return [[to.x, toY, to.z]];
        }
        const a = nearNode(from.x, from.y, from.z, fromFloor, originIgnore);
        const bIdx = nearNode(to.x, toY, to.z, to.floor, to.floor===fromFloor?originIgnore:ignore);
        if (a < 0 || bIdx < 0) return [];
        const goal = nodes[bIdx];
        if (!goal) return [];
        const dist = (k: number) => {
          const n = nodes[k];
          return n ? Math.hypot(n.x - goal.x, n.y - goal.y, n.z - goal.z) : Infinity;
        };
        const gScore = new Map<number, number>([[a, 0]]);
        const prev = new Map<number, number>();
        const closed = new Set<number>();
        const heap: [number, number][] = [[dist(a), a]];
        const heapPush = (item: [number, number]) => {
          heap.push(item);
          let i = heap.length - 1;
          while (i > 0) {
            const parent = (i - 1) >> 1;
            if ((heap[parent]?.[0] ?? Infinity) <= item[0]) break;
            heap[i] = heap[parent] as [number, number];
            i = parent;
          }
          heap[i] = item;
        };
        const heapPop = (): number | undefined => {
          const top = heap[0]?.[1];
          const last = heap.pop();
          if (heap.length && last) {
            let i = 0;
            for (;;) {
              const l = i * 2 + 1;
              const rgt = l + 1;
              let child = -1;
              if (l < heap.length && (heap[l]?.[0] ?? Infinity) < last[0]) child = l;
              if (
                rgt < heap.length &&
                (heap[rgt]?.[0] ?? Infinity) < (child >= 0 ? (heap[child]?.[0] ?? Infinity) : last[0])
              )
                child = rgt;
              if (child < 0) break;
              heap[i] = heap[child] as [number, number];
              i = child;
            }
            heap[i] = last;
          }
          return top;
        };
        while (heap.length) {
          const q = heapPop();
          if (q === undefined) break;
          if (q === bIdx) {
            const raw: PathPt[] = [[to.x, toY, to.z]];
            for (let n: number | undefined = q; n !== undefined; n = prev.get(n)) {
              const node = nodes[n];
              if (node) raw.push([node.x, node.y, node.z]);
            }
            raw.reverse();
            // Greedy shortcutting within one floor; ramp points stay.
            const simple: PathPt[] = [];
            let cur: PathPt = [from.x, from.y, from.z];
            let i = 0;
            while (i < raw.length) {
              let k = raw.length - 1;
              const rk = () => raw[k] ?? cur;
              while (
                k > i &&
                (Math.abs(rk()[1] - cur[1]) > 0.05 ||
                  !clearLine(
                    cur[1] > FH * 0.55 ? 1 : 0,
                    cur[0],
                    cur[2],
                    rk()[0],
                    rk()[2],
                    Math.round(cur[1]/FH)===fromFloor?originIgnore:ignore,
                  ))
              )
                k--;
              simple.push(rk());
              cur = rk();
              i = k + 1;
            }
            return simple;
          }
          if (closed.has(q)) continue;
          closed.add(q);
          const qNode = nodes[q];
          if (!qNode) continue;
          for (const k of neighbours(q)) {
            if (!legal[k] || closed.has(k)) continue;
            const n = nodes[k];
            if (!n) continue;
            const gg =
              (gScore.get(q) ?? 0) + Math.hypot(n.x - qNode.x, n.y - qNode.y, n.z - qNode.z);
            if (gg < (gScore.get(k) ?? Infinity)) {
              gScore.set(k, gg);
              prev.set(k, q);
              heapPush([gg + dist(k), k]);
            }
          }
        }
        return [];
      }

      function seatAccess(s:MapStation):WalkStation|null{
        if(!s.seatApproach)return null;
        const [x,z]=s.seatApproach;
        if(!free(s.floor,x,z,BODY_R)||!clearLine(s.floor,x,z,s.x,s.z,[[s.x,s.z]],BODY_R))return null;
        return {id:"ground",x,z,floor:s.floor,yaw:s.yaw,action:"stand",zone:s.zone};
      }
      /** Start and finish a calibrated chair via its authored clear access
       * point, not through its back/armrest or an arbitrary seat shortcut. */
      function routeWithSeatAccess(from:{x:number;y:number;z:number},to:MapStation,departing?:MapStation|null,departureIgnore:Pt[]=[]):PathPt[]{
        const exit=departing?.seatApproach&&departing.id!==to.id&&Math.hypot(from.x-departing.x,from.z-departing.z)<.12?seatAccess(departing):null;
        if(departing?.seatApproach&&departing.id!==to.id&&Math.hypot(from.x-departing.x,from.z-departing.z)<.12&&!exit)return [];
        const entry=to.seatApproach?seatAccess(to):null;if(to.seatApproach&&!entry)return [];
        const middle=route(exit?{x:exit.x,y:stationY(exit),z:exit.z}:from,entry??to,exit?[]:departureIgnore);
        if(!middle.length)return [];
        return [...(exit?[[exit.x,stationY(exit),exit.z] as PathPt]:[]),...middle,...(entry?[[to.x,stationY(to),to.z] as PathPt]:[])];
      }

      // ---------------------------------------------------------- characters
      const targets: THREE.Object3D[] = [];
      function art(w: number, h: number, fn: (g: CanvasRenderingContext2D) => void) {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const g = c.getContext("2d");
        if (g) fn(g);
        const tx = new THREE.CanvasTexture(c);
        tx.colorSpace = THREE.SRGBColorSpace;
        tx.anisotropy = 4;
        return tx;
      }
      const parseColor = (hex: string, fallback: number) => {
        const n = parseInt(hex.replace("#", ""), 16);
        return Number.isFinite(n) ? n : fallback;
      };
      const hairPal = [0x4c352c, 0x423331, 0x332f2e, 0x9a543d, 0x634334, 0x59392b, 0x8e563d];
      const skinPal = [0xf1c19a, 0xf5c5a2, 0xe6b18c, 0xf2c4a3, 0xeab38d, 0xeac09b, 0xe9b393];
      const pantsPal = [0x443e37, 0x775b4b, 0x3b4d57, 0x775b47, 0x3f5050, 0x5a5043, 0x454554];
      const SPH = new THREE.SphereGeometry(1, 18, 14);
      const BOX = new THREE.BoxGeometry(1, 1, 1);
      const CYL = new THREE.CylinderGeometry(1, 1, 1, 18);

      interface Actor {
        person: Person;
        root: THREE.Group;
        rig: THREE.Group;
        hips: THREE.Group;
        body: THREE.Group;
        neck: THREE.Group;
        arms: [THREE.Group, THREE.Group][];
        legs: [THREE.Group, THREE.Group][];
        cup: THREE.Group;
        coffeeMug?:THREE.Object3D;
        gymProps?:ReturnType<typeof attachGymProps>;
        coffeeUntil:number;
        sipUntil:number;
        drawBadgeCard: (status: SceneStatus) => void;
        badgeTex: THREE.CanvasTexture;
        model?: THREE.Group;
        mixer?: THREE.AnimationMixer;
        clips?: Map<string, THREE.AnimationAction>;
        clipName?: string;
        modelLift: number;
        seatFwd: number;
        tailUnadjusted?:THREE.Quaternion;
        tailLiftCurrent?:number;
        greetUntil?: number;
        reactStart: number;
        reactUntil: number;
        lineIndex: number;
        ring: THREE.Mesh;
        ringMat: THREE.MeshBasicMaterial;
        badgeStatus: SceneStatus;
        path: PathPt[];
        walking: boolean;
        dest: MapStation | null;
        action: StationAction;
        hold: number;
        idleClockMs:number;
        departureAnchor:{x:number;z:number;floor:number}|null;
        stuckRecoveries:number;
        heading: number;
        visualPose?:MotionPose;
        stairVisualLift?:number;
        phase: number;
        speed: number;
        seq: number;
        forcedKey: string;
        retryIn: number;
        anchorX: number;
        anchorZ: number;
        stuckT: number;
        yieldUntil: number;
        arrivalRetries: number;
        vacateAt: number;
        chatUntil: number;
        /** Optional short grace; restores do not freeze NPC simulation. */
        graceUntil: number;
        graceStatus: string;
        patrol:{wanderCalls:number;wanderStarted:number;wanderFailures:number;noOptions:number;
          travelAttempts:number;travelStarted:number;targetBlocked:number;occupied:number;noRoute:number;
          stuckReplans:number;stuckNoRoute:number;stuckRetired:number;lastFailure:string|null};
        /** V4 game-action clip for tap reactions / idle / jump. */
        reactClip: string;
        actionClip: string;
        actionUntil: number;
        nextIdleAt: number;
      }
      const actors: Actor[] = [];
      interface LoungerRuntime {
        actor:Actor;
        station:MapStation;
        plan:LoungerPlan;
        state:LoungerState|null;
        afterExit?:()=>void;
        clipsActive:Set<string>;
        samplerOwned:boolean;
      }
      let loungerRun:LoungerRuntime|null=null;
      const tailAxis=new THREE.Vector3(1,0,0),tailOffset=new THREE.Quaternion();

      function part(
        parent: THREE.Object3D,
        geo: THREE.BufferGeometry,
        color: number,
        x: number,
        y: number,
        z: number,
        sx: number,
        sy: number,
        sz: number,
        ownerId?: string,
      ) {
        const mesh = new THREE.Mesh(
          geo,
          new THREE.MeshStandardMaterial({ color, roughness: 0.82 }),
        );
        mesh.position.set(x, y, z);
        mesh.scale.set(sx, sy, sz);
        if (ownerId) {
          mesh.userData.ownerId = ownerId;
          targets.push(mesh);
        }
        parent.add(mesh);
        return mesh;
      }
      const grp = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        parent.add(g);
        return g;
      };

      // Procedural chibi stand-in until the Mint model lands (and the
      // fallback if it never does): coloured sweater, hair shell, eyes,
      // chest 工牌， swinging arms/legs.
      function character(person: Person, i: number): Actor {
        const ownerId = `p:${person.id}`;
        const jacket = parseColor(person.color, 0x336150);
        const hair = hairPal[i % hairPal.length] ?? 0x4c352c;
        const skin = skinPal[i % skinPal.length] ?? 0xf1c19a;
        const pants = pantsPal[i % pantsPal.length] ?? 0x443e37;
        const root = grp(scene);
        root.userData.ownerId = ownerId;
        const rig = grp(root);
        const hips = grp(rig, 0, 0.54, 0);
        const body = grp(hips);
        part(body, SPH, jacket, 0, 0.24, 0, 0.216, 0.276, 0.154, ownerId);
        part(body, SPH, 0xf3deba, 0, 0.42, 0.018, 0.157, 0.075, 0.14);
        // 工牌 pinned flat on the chest — part of the outfit, redrawn
        // when the status changes. Same texture rides the Mint model.
        const badgeCanvas = document.createElement("canvas");
        badgeCanvas.width = 256;
        badgeCanvas.height = 320;
        const badgeTex = new THREE.CanvasTexture(badgeCanvas);
        badgeTex.colorSpace = THREE.SRGBColorSpace;
        const drawBadgeCard = (status: SceneStatus) => {
          const g = badgeCanvas.getContext("2d");
          if (!g) return;
          g.clearRect(0, 0, 256, 320);
          const rr = (x: number, y: number, w: number, h: number, r: number) => {
            g.beginPath();
            if (typeof g.roundRect === "function") g.roundRect(x, y, w, h, r);
            else g.rect(x, y, w, h);
          };
          g.fillStyle = "#fffdf2";
          rr(6, 6, 244, 308, 26);
          g.fill();
          g.strokeStyle = "#d8c9a3";
          g.lineWidth = 5;
          g.stroke();
          g.fillStyle = person.isBoss ? "#d9a441" : person.color;
          rr(6, 6, 244, 58, 26);
          g.fill();
          g.fillRect(6, 40, 244, 24);
          g.textAlign = "center";
          g.fillStyle = "#263f35";
          const nameSize = person.name.length > 4 ? 52 : person.name.length > 2 ? 66 : 84;
          g.font = `900 ${nameSize}px "PingFang SC","Noto Sans CJK SC",sans-serif`;
          g.fillText(person.name, 128, 168, 228);
          g.font = `700 40px "PingFang SC","Noto Sans CJK SC",sans-serif`;
          g.fillStyle = "#7a6f5c";
          g.fillText(person.isBoss ? "老板" : "员工", 128, 226);
          g.fillStyle = STATUS_DOT[status];
          g.beginPath();
          g.arc(78, 276, 15, 0, 2 * PI);
          g.fill();
          g.fillStyle = "#5c5546";
          g.font = `700 38px "PingFang SC","Noto Sans CJK SC",sans-serif`;
          g.textAlign = "left";
          g.fillText(STATUS_LABEL[status].replace("讨论中", "").replace("休息", ""), 104, 290);
          badgeTex.needsUpdate = true;
        };
        drawBadgeCard(person.status);
        const card = new THREE.Mesh(
          new THREE.PlaneGeometry(0.2, 0.25),
          new THREE.MeshStandardMaterial({ map: badgeTex, roughness: 0.65 }),
        );
        card.position.set(0.08, 0.26, 0.175);
        card.rotation.set(-0.1, 0.1, 0.03);
        card.userData.ownerId = ownerId;
        targets.push(card);
        body.add(card);
        const neck = grp(body, 0, 0.57, 0);
        part(neck, SPH, hair, 0, 0.1, -0.055, 0.235, 0.23, 0.205, ownerId);
        part(neck, SPH, skin, 0, 0.055, 0.015, 0.205, 0.2, 0.175, ownerId);
        // Cat ears, like the Mint models they stand in for.
        for (const s of [-1, 1]) {
          const ear = part(neck, new THREE.ConeGeometry(0.075, 0.16, 10), hair, 0.13 * s, 0.3, -0.02, 1, 1, 1);
          ear.rotation.z = -0.25 * s;
          part(neck, SPH, 0x33231d, 0.075 * s, 0.07, 0.175, 0.026, 0.04, 0.02);
          part(neck, SPH, 0xf2a0a0, 0.13 * s, -0.01, 0.155, 0.04, 0.025, 0.02);
        }
        const arms: [THREE.Group, THREE.Group][] = [];
        const legs: [THREE.Group, THREE.Group][] = [];
        for (const s of [-1, 1]) {
          const arm = grp(body, 0.194 * s, 0.349, 0);
          part(arm, SPH, jacket, 0.009 * s, -0.102, 0, 0.078, 0.14, 0.092);
          const elbow = grp(arm, 0.012 * s, -0.204, 0);
          part(elbow, SPH, jacket, 0, -0.064, 0, 0.069, 0.085, 0.075);
          part(elbow, SPH, skin, 0, -0.154, 0.012, 0.069, 0.081, 0.069);
          arms.push([arm, elbow]);
          const leg = grp(hips, 0.089 * s, 0, 0);
          part(leg, SPH, pants, 0, -0.108, 0, 0.087, 0.142, 0.101);
          const knee = grp(leg, 0, -0.216, 0);
          part(knee, SPH, pants, 0, -0.093, 0, 0.08, 0.115, 0.086);
          part(knee, SPH, 0xe8d5ae, 0, -0.197, 0.055, 0.087, 0.061, 0.139);
          legs.push([leg, knee]);
        }
        const cup = grp(arms[1]?.[1] ?? body, 0, -0.14, 0.02);
        part(cup, CYL, 0xf7f0dd, 0, 0.024, 0.063, 0.059, 0.107, 0.059);
        part(cup, CYL, 0x60422d, 0, 0.079, 0.063, 0.052, 0.005, 0.052);
        cup.visible = false;
        // Soft blob shadow (the building casts the real ones).
        const blob = new THREE.Mesh(
          new THREE.CircleGeometry(0.34, 24),
          new THREE.MeshBasicMaterial({ color: 0x1d2b24, transparent: true, opacity: 0.22, depthWrite: false }),
        );
        blob.rotation.x = -PI / 2;
        blob.position.y = 0.015;
        root.add(blob);
        const ringMat = new THREE.MeshBasicMaterial({
          color: person.isBoss ? 0xd9a441 : jacket,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.44, 40), ringMat);
        ring.rotation.x = -PI / 2;
        ring.position.y = 0.03;
        root.add(ring);
        const actor: Actor = {
          person,
          root,
          rig,
          hips,
          body,
          neck,
          arms,
          legs,
          cup,
          coffeeUntil:readCoffee(coffeeStorage(),person.id,Date.now()),sipUntil:0,
          drawBadgeCard,
          badgeTex,
          modelLift: 0,
          seatFwd: 0,
          badgeStatus: person.status,
          path: [],
          walking: false,
          dest: null,
          action: "stand",
          hold: 3 + i * 1.7,
          idleClockMs:0,departureAnchor:null,stuckRecoveries:0,
          heading: 0,
          phase: i * 0.81,
          speed: 1.12 + (i % 3) * 0.14,
          seq: 0,
          forcedKey: "",
          retryIn: 0,
          anchorX: 0,
          anchorZ: 0,
          stuckT: 0,
          yieldUntil: 0,
          arrivalRetries: 0,
          vacateAt: 0,
          chatUntil: 0,
          graceUntil: 0,
          graceStatus: "",
          patrol:{wanderCalls:0,wanderStarted:0,wanderFailures:0,noOptions:0,travelAttempts:0,
            travelStarted:0,targetBlocked:0,occupied:0,noRoute:0,stuckReplans:0,stuckNoRoute:0,stuckRetired:0,lastFailure:null},
          reactClip: "Wave",
          actionClip: "",
          actionUntil: 0,
          nextIdleAt: performance.now() + 25_000 + i * 9_000,
          reactStart: 0,
          reactUntil: 0,
          lineIndex: 0,
          ring,
          ringMat,
        };
        actors.push(actor);
        return actor;
      }

      type TemplateGltf = GLTF;
      let templateGltf: TemplateGltf | null = null;
      let templateJob:Promise<TemplateGltf>|undefined;
      let roleClips:THREE.AnimationClip[]|undefined;
      function prepareSharedRig():Promise<TemplateGltf>{
        if(templateGltf)return Promise.resolve(templateGltf);
        if(!templateJob)templateJob=(async()=>{
          if(!pluginRegistry.get("mint-template"))throw new Error("共享骨骼插件未注册");
          const lease=await assetSession.acquire(mintTemplate,parseGltf,{priority:90,attempts:3,dispose:dropGltf});
          const gltf=lease.value;
          if(disposed){dropGltf(gltf);lease.release();throw new Error("场景已关闭");}
          templateGltf=gltf;
          return gltf;
        })();
        return templateJob;
      }
      const assetErrors: string[] = []; // map/prop errors, not reset on a role retry
      const roleErrors=new Map<number,string>();
      // Model group assignment alone occurs before all bindings/animations.
      // Do not equate that partial state with a fully installed role.
      const readyRoles=new Set<number>();
      let templateError="";
      let roleLoading=false;
      let rolePhase=false;
      let lastAssetUi = 0;
      let rolesDone = 0;
      let rolesTotal = 0;
      const standardAssets=[mapPlugin.modelAsset,mintTemplate,
        ...mapPlugin.sceneObjects.flatMap(def=>def.kind==="model"?[def.asset]:[]),
        ...roster.flatMap(person=>{const role=getRolePlugin(person);return role?[role.diffuse,...(role.accessory?[role.accessory]:[])]:[];})];
      const packageLedger=new StartupPackageLedger(standardAssets.map(r=>({id:r.id,bytes:compiledPackageBytes(r)})));
      const assetSession = new AssetSession(lightProfile ? 2 : 3, (state: AssetStatus) => {
        if(disposed)return;
        const isBuilding=state.id===mapPlugin.modelAsset.id;packageLedger.note(state);
        if(perf.enabled){perf.mark("asset:"+state.id+":"+state.phase);if(state.phase==="ready")perf.asset("cache:"+state.id,state.cacheSource??"read");}
        const summary=packageLedger.text();
        const d=describeAsset(state);
        const now=performance.now();
        if(now-lastAssetUi>180||state.phase==="failed"||state.phase==="ready"){
          lastAssetUi=now;
          if(propsRef.current.worldActive&&!worldPlayable){
            showStartup(state.id===mintTemplate.id?"同步准备共享角色骨骼":rolePhase?"正在准备人物":state.id.startsWith("character/")?"同步准备当前人物":state.phase==="decoding"?"正在准备地图模型与贴图":"正在下载当前地图",d.detail+"。"+summary,state.phase==="fetching"?d.bytes:undefined);
          }
          if(!rolePhase&&isBuilding)uiRef.current.setLoadStatus({stage:"building",loaded:0,total:0,attempt:state.attempt,resourceDetail:d.detail,resourceBytes:d.bytes,packageSummary:summary});
          else if(rolePhase)uiRef.current.setLoadStatus({stage:"people",loaded:rolesDone,total:rolesTotal,attempt:state.attempt,resourceDetail:d.detail,resourceBytes:d.bytes,packageSummary:summary});
        }
        if(!isBuilding)return;
        if(perf.enabled){
          perf.mark("building-"+state.phase);
          perf.asset("buildingAttempt",state.attempt);
          if(state.phase==="ready"){
            perf.asset("buildingReportedBytes",state.loaded);
            perf.asset("buildingByteCacheHit",state.cacheHit??false);
          }
        }
      });
      const parseGltf = parseEmbeddedGltf;
      const dropGltf = (gltf:TemplateGltf) => disposeObjectTrees([gltf.scene]);
      async function parseDiffuse(bytes:ArrayBuffer) {
        const tex=await decodeEmbeddedTexture(bytes,"image/jpeg");
        tex.flipY=false; tex.colorSpace=THREE.SRGBColorSpace;
        tex.wrapS=THREE.RepeatWrapping; tex.wrapT=THREE.RepeatWrapping;
        tex.anisotropy=anisotropy();
        return tex;
      }
      type RoleTextureBinding={spec:RolePlugin;base:THREE.Texture;materials:THREE.MeshStandardMaterial[];hd?:AssetLease<THREE.Texture>;pending:boolean;failed:boolean};
      const roleTextures:RoleTextureBinding[]=[];
      let hdSession:AssetSession|null=null;
      const wantsHD=()=>worldAssetsReady&&worldPlayable&&propsRef.current.worldActive&&!propsRef.current.worldHold&&appliedQuality==="hd";
      function clearHD(){
        hdSession?.close();hdSession=null;
        for(const b of roleTextures){
          if(b.hd){for(const m of b.materials){m.map=b.base;m.needsUpdate=true;}disposeDecodedTexture(b.hd.value);b.hd.release();b.hd=undefined;}
          b.pending=false;b.failed=false;
        }
      }
      function syncHD(){
        if(!wantsHD()){if(hdSession)clearHD();return;}
        if(!hdSession)hdSession=new AssetSession(2);
        const session=hdSession;
        for(const b of roleTextures){
          if(b.hd||b.pending||b.failed)continue;
          b.pending=true;
          void session.acquire(b.spec.diffuseHD,parseDiffuse,{priority:20,attempts:2,dispose:disposeDecodedTexture}).then(lease=>{
            if(disposed||hdSession!==session||!wantsHD()){disposeDecodedTexture(lease.value);lease.release();return;}
            b.pending=false;b.hd=lease;
            lease.value.anisotropy=anisotropy();lease.value.needsUpdate=true;
            for(const m of b.materials){m.map=lease.value;m.needsUpdate=true;}
          },()=>{if(!disposed&&hdSession===session){b.pending=false;b.failed=true;}});
        }
      }
      function applyTextureSampling(){
        // Update UV sampling only; do not replace or hide scene geometry.
        const seen=new Set<THREE.Texture>();
        scene.traverse(o=>{if(o instanceof THREE.Mesh){
          for(const m of Array.isArray(o.material)?o.material:[o.material]){
            const mat=m as THREE.MeshStandardMaterial;
            for(const t of [mat.map,mat.normalMap,mat.roughnessMap,mat.metalnessMap,mat.aoMap])if(t&&!seen.has(t)){
              seen.add(t);const a=anisotropy();if(t.anisotropy!==a){t.anisotropy=a;t.needsUpdate=true;}
            }
          }
        }});
      }
      function acquireRoleInputs(spec:RolePlugin,beforeParse?:()=>Promise<void>,priorityBump=0){
        return Promise.allSettled([
          assetSession.acquire(spec.diffuse,parseDiffuse,{dispose:disposeDecodedTexture,priority:20+priorityBump,beforeParse}),
          spec.accessory ? assetSession.acquire(spec.accessory,parseGltf,{dispose:dropGltf,priority:10+priorityBump,beforeParse}) : Promise.resolve(null),
        ] as const);
      }
      type RoleInputs=ReturnType<typeof acquireRoleInputs>;
      type PrimaryInputs={actorId:number;specId:string;input:RoleInputs};
      let primaryInputs:PrimaryInputs|undefined;
      function disposePreparedRole(input:RoleInputs){
        void input.then(([texture,accessory])=>{
          if(texture.status==="fulfilled"){disposeDecodedTexture(texture.value.value);texture.value.release();}
          if(accessory.status==="fulfilled"&&accessory.value){dropGltf(accessory.value.value);accessory.value.release();}
        });
      }
      function dropPrimaryInputs(){if(primaryInputs){disposePreparedRole(primaryInputs.input);primaryInputs=undefined;}}
      function takePrimaryInputs(actor:Actor,spec:RolePlugin){
        const early=primaryInputs;if(!early)return;
        primaryInputs=undefined;
        if(early.actorId===actor.person.id&&early.specId===spec.id)return early.input;
        // A control change during the initial load cannot bind stale assets
        // to the new character. Release the old, unmounted preparations.
        disposePreparedRole(early.input);
      }
      function prepareCurrentRole(){
        const actor=actors.find(a=>a.person.id===controlledIdRef.current),spec=actor&&getRolePlugin(actor.person);
        if(!actor||!spec||!pluginRegistry.get(spec.id)||primaryInputs)return;
        perf.mark("startup-primary-prefetch");
        // The map and shared rig are queued first. Required map props retain
        // priority 50; this independent character input may use a freed slot
        // but is not installed until both map and skeleton are validated.
        primaryInputs={actorId:actor.person.id,specId:spec.id,input:acquireRoleInputs(spec,undefined,20)};
      }
      async function loadRoleModel(actor:Actor,spec:RolePlugin,gltf:TemplateGltf,beforeParse?:()=>Promise<void>) {
        const ownerId = `p:${actor.person.id}`;
        // A role is only swapped in when its own texture and accessories
        // are ready. A partial failed role retains the identifiable proxy.
        const [texResult,accResult]=await (takePrimaryInputs(actor,spec)??acquireRoleInputs(spec,beforeParse));
        if (disposed || texResult.status==="rejected" || accResult.status==="rejected") {
          if(texResult.status==="fulfilled"){disposeDecodedTexture(texResult.value.value);texResult.value.release();}
          if(accResult.status==="fulfilled" && accResult.value){dropGltf(accResult.value.value);accResult.value.release();}
          if (!disposed) {
            const reason=texResult.status==="rejected"?texResult.reason:accResult.status==="rejected"?accResult.reason:"scene closed";
            throw new Error(spec.label+": "+String(reason));
          }
          return;
        }
        const diffuse=texResult.value.value;
        const accessory=accResult.value?.value??null;
        if (accessory && (!accessory.scene.children.length ||
            accessory.scene.children.some(n=>!n.userData.attached_to || !gltf.scene.getObjectByName(n.userData.attached_to as string)))) {
          disposeDecodedTexture(diffuse); dropGltf(accessory);texResult.value.release();accResult.value?.release();
          throw new Error(spec.label+": accessory bone mapping invalid");
        }
            const inner = cloneSkeleton(gltf.scene) as THREE.Group;
            assetSession.retain(mintTemplate); // one shared template lease per actor
            const scale = 0.78;
            inner.scale.setScalar(scale);
            inner.position.set(-0.1 * scale, 0.954955 * scale, -0.2 * scale);
            const skinMaterials:THREE.MeshStandardMaterial[]=[];
            inner.traverse((o) => {
              if (o instanceof THREE.Mesh) {
                o.userData.ownerId = ownerId;
                o.frustumCulled = false;
                if (o instanceof THREE.SkinnedMesh) {
                  const m = (o.material as THREE.MeshStandardMaterial).clone();
                  m.metalness = 0;
                  m.roughness = 0.92;
                  m.envMapIntensity = 0.35;
                  if (envTex) m.envMap = envTex;
                  o.material = m;
                  m.map = diffuse;
                  m.needsUpdate = true;skinMaterials.push(m);
                }
                targets.push(o);
              }
            });
            const model = new THREE.Group();
            model.add(inner);
            scene.add(model);
            actor.model = model;
            roleTextures.push({spec,base:diffuse,materials:skinMaterials,pending:false,failed:false});
            const mixer = new THREE.AnimationMixer(inner);
            actor.mixer = mixer;
            // Authored tracks are immutable during playback. Reuse the same
            // generated carry/sip clips; each actor still owns its mixer/actions.
            roleClips??=[...gltf.animations,...coffeeAnimations(gltf.animations),...(compiledAnnex?.hasGym?gymAnimations(gltf.animations,inner):[]),...(compiledAnnex?doorAnimations(gltf.animations,inner):[])];
            actor.clips = new Map(roleClips.map((clip) => [clip.name, mixer.clipAction(clip)]));
            actor.coffeeMug=inner.getObjectByName("CoffeeMug");
            if(compiledAnnex?.hasGym)actor.gymProps=attachGymProps(inner);
            if(actor.coffeeMug)actor.coffeeMug.visible=false;
            const chest = inner.getObjectByName("Chest");
            if (chest) {
              const card = new THREE.Mesh(
                new THREE.PlaneGeometry(0.24, 0.3),
                new THREE.MeshStandardMaterial({ map: actor.badgeTex, roughness: 0.65 }),
              );
              card.position.set(0.12, -0.04, 0.245);
              card.rotation.set(-0.12, 0.08, 0.03);
              card.userData.ownerId = ownerId;
              chest.add(card);
              targets.push(card);
            }
            if (spec.bossCrown) {
              const head = inner.getObjectByName("Head");
              if (head) {
                const gold = new THREE.MeshStandardMaterial({
                  color: 0xd9a441,
                  metalness: 0.55,
                  roughness: 0.32,
                  side: THREE.DoubleSide,
                });
                const crown = new THREE.Group();
                crown.position.set(0, 0.56, 0.02);
                crown.rotation.set(-0.07, 0, 0.14);
                crown.scale.setScalar(1.4);
                crown.add(
                  new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.165, 0.09, 24, 1, true), gold),
                );
                const rim = new THREE.Mesh(new THREE.TorusGeometry(0.163, 0.017, 10, 28), gold);
                rim.rotation.x = PI / 2;
                rim.position.y = -0.045;
                crown.add(rim);
                for (let i = 0; i < 5; i++) {
                  const ang = (i / 5) * PI * 2 + PI / 2;
                  const spike = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.14, 8), gold);
                  spike.position.set(Math.cos(ang) * 0.142, 0.1, Math.sin(ang) * 0.142);
                  crown.add(spike);
                  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), gold);
                  tip.position.set(Math.cos(ang) * 0.142, 0.185, Math.sin(ang) * 0.142);
                  crown.add(tip);
                }
                const gem = new THREE.Mesh(
                  new THREE.OctahedronGeometry(0.04),
                  new THREE.MeshStandardMaterial({
                    color: 0x1f7a5c,
                    emissive: 0x0d3d2c,
                    roughness: 0.25,
                  }),
                );
                gem.position.set(0, 0, 0.16);
                gem.scale.set(1, 1.25, 0.55);
                crown.add(gem);
                crown.traverse((o) => {
                  if (o instanceof THREE.Mesh) {
                    o.userData.ownerId = ownerId;
                    o.frustumCulled = false;
                    targets.push(o);
                  }
                });
                head.add(crown);
              }
            }
            if (accessory) {
              for (const node of [...accessory.scene.children]) {
                const bone = inner.getObjectByName(node.userData.attached_to as string)!;
                node.traverse(o => {
                  if (o instanceof THREE.Mesh) {
                    o.userData.ownerId = ownerId;
                    o.frustumCulled = false;
                    targets.push(o);
                  }
                });
                bone.add(node);
              }
            }
            actor.rig.visible = false;
            actor.clipName = undefined;
            if (actor.person.isBoss) actor.greetUntil = performance.now() + 4200;

      }

      async function activateRoles() {
        if(disposed||roleLoading)return;
        roleLoading=true;rolePhase=true;
        perf.mark("roles-start");
        const known = actors.map(actor=>({actor,spec:getRolePlugin(actor.person)})).filter(x=>x.spec!==undefined);
        rolesTotal=known.length;
        const remaining=known.filter(x=>!readyRoles.has(x.actor.person.id));
        rolesDone=known.length-remaining.length;
        uiRef.current.setLoadStatus({stage:"people",loaded:rolesDone,total:rolesTotal,attempt:1});
        templateError="";
        for(const {actor} of remaining)roleErrors.delete(actor.person.id);
        const load=async({actor,spec}:typeof known[number],beforeParse?:()=>Promise<void>)=>{
          try{
            if(!spec||!pluginRegistry.get(spec.id))throw new Error("角色插件未注册");
            await loadRoleModel(actor,spec,templateGltf!,beforeParse);
            if(!disposed){
              if(!actor.model)throw Error("角色模型尚未完整安装");
              readyRoles.add(actor.person.id);
            }
          }catch(err){if(!disposed)roleErrors.set(actor.person.id,err instanceof Error?err.message:String(err));}
          finally{
            if(!disposed){
              rolesDone=readyRoles.size;
              canvas.dataset.roleModels=String(readyRoles.size);
              uiRef.current.setLoadStatus({stage:"people",loaded:rolesDone,total:rolesTotal,attempt:1});
            }
          }
        };
        try{
          if(!templateGltf)await prepareSharedRig();
          if(disposed)return;
          // Current person first, not a fixed boss id (last selected role may
          // be restored). Other actors still have their existing procedural
          // proxy until a complete, validated role can replace it.
          const main=remaining.find(x=>x.actor.person.id===controlledIdRef.current);
          if(main)await load(main);
          if(disposed)return;
          // Start the bounded background byte reads now; do not gate network
          // or integrity verification on a GPU frame. Only heavy scene/model
          // parsing waits for the real first playable frame (or bounded wake).
          const firstFrameGate=main&&readyRoles.has(main.actor.person.id)&&propsRef.current.worldActive&&!worldPlayable&&document.visibilityState==="visible"?
            new Promise<void>(resolve=>{
              const timer=window.setTimeout(done,2500);
              function done(){window.clearTimeout(timer);firstPlayableWake=undefined;resolve();}
              firstPlayableWake=done;
            }):undefined;
          if(disposed)return;
          await Promise.all(remaining.filter(x=>x!==main).map(x=>load(x,firstFrameGate?()=>firstFrameGate:undefined)));
        }catch(err){if(!disposed){templateError=err instanceof Error?err.message:String(err);if(!templateGltf)templateJob=undefined;}}
        finally{roleLoading=false;}
        if(!disposed){
          const errors=[...assetErrors,...roleErrors.values(),...(templateError?[templateError]:[])];
          const partialRole=known.some(x=>x.actor.model&&!readyRoles.has(x.actor.person.id));
          const fullSceneRetry=assetErrors.length>0||partialRole;
          const failureDetail=(errors.length&&navigator.onLine===false?"当前离线；恢复连接后可重试。\n":"")+errors.join("；")+
            (errors.length&&fullSceneRetry?"\n需重新准备当前场景，避免重复装配未完成角色或物件。":"");
          canvas.dataset.roleModels=String(readyRoles.size);
          canvas.dataset.assetFailures=String(errors.length);
          perf.mark("roles-complete");
          perf.asset("roleModels",readyRoles.size);
          if(errors.length)failWorld(errors.join("；"));else{worldAssetsReady=true;perf.mark("world-assets-ready");}
          // Verification/parse completion is not the final drawn frame.
          // Keep preparing until the complete frame actually submits.
          uiRef.current.setLoadStatus({stage:errors.length?"degraded":"people",loaded:readyRoles.size,total:rolesTotal,attempt:1,
            detail:failureDetail,resourceDetail:errors.length?undefined:"模型已校验解析，等待完整绘制帧",packageSummary:packageLedger.text()});
          // Retrying a failed model must not unload the building or the
          // successful role instances. Required prop failures still use
          // established scene retry; no navigation safety gate is bypassed.
          // A rare post-assignment assembly failure may own partially
          // attached GPU objects. The established scene retry safely frees
          // those; never double-install that half-built actor. Ordinary
          // download/parse failures have no model and retry in-place.
          roleRetryRef.current=fullSceneRetry?null:()=>void activateRoles();
        }
      }

      function setClip(
        a: Actor,
        name: string,
        timeScale = 1,
        mode: "loop" | "once" | "hold" = "loop",
      ) {
        if (!a.mixer || !a.clips) return;
        const next = a.clips.get(name) ?? a.clips.get("Idle");
        if (!next) return;
        if (a.clipName !== name) {
          const prev = a.clipName ? a.clips.get(a.clipName) : undefined;
          next.reset();
          next.setLoop(mode === "loop" ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
          next.clampWhenFinished = mode !== "loop";
          if (mode === "hold") next.time = Math.max(0, next.getClip().duration - 0.01);
          next.timeScale = timeScale;
          next.fadeIn(0.18).play();
          prev?.fadeOut(0.18);
          a.clipName = name;
        } else {
          next.timeScale = timeScale;
        }
      }

      roster.forEach((p, i) => character(p, i));
      const bossActor = actors[0] as Actor;

      // ---------------------------------------------------------- tap greeting
      interface Spark {
        sprite: THREE.Sprite;
        mat: THREE.SpriteMaterial;
        t0: number;
        x: number;
        y: number;
        z: number;
        vx: number;
        vy: number;
        vz: number;
        size: number;
      }
      const sparks: Spark[] = [];
      const sparkTex = art(128, 128, (g) => {
        g.clearRect(0, 0, 128, 128);
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.moveTo(64, 6);
        g.quadraticCurveTo(64, 64, 122, 64);
        g.quadraticCurveTo(64, 64, 64, 122);
        g.quadraticCurveTo(64, 64, 6, 64);
        g.quadraticCurveTo(64, 64, 64, 6);
        g.fill();
      });
      function burstSparks(x: number, y: number, z: number, color: number) {
        if (reduced) return;
        for (let k = 0; k < 8; k++) {
          const mat = new THREE.SpriteMaterial({
            map: sparkTex,
            color,
            transparent: true,
            depthWrite: false,
          });
          const sprite = new THREE.Sprite(mat);
          const ang = (k / 8) * 2 * PI + rng() * 0.6;
          const spark: Spark = {
            sprite,
            mat,
            t0: performance.now(),
            x,
            y: y + rng() * 0.25,
            z,
            vx: Math.cos(ang) * (0.35 + rng() * 0.4),
            vy: 0.55 + rng() * 0.5,
            vz: Math.sin(ang) * (0.35 + rng() * 0.4),
            size: 0.13 + rng() * 0.12,
          };
          sprite.position.set(spark.x, spark.y, spark.z);
          sprite.scale.setScalar(0.01);
          scene.add(sprite);
          sparks.push(spark);
        }
      }
      function stepSparks() {
        const now = performance.now();
        for (let k = sparks.length - 1; k >= 0; k--) {
          const s = sparks[k];
          if (!s) continue;
          const t = (now - s.t0) / 950;
          if (t >= 1) {
            scene.remove(s.sprite);
            s.mat.dispose();
            sparks.splice(k, 1);
            continue;
          }
          const sec = t * 0.95;
          s.sprite.position.set(s.x + s.vx * sec, s.y + s.vy * sec - 0.35 * sec * sec, s.z + s.vz * sec);
          s.sprite.scale.setScalar(s.size * Math.sin(Math.min(1, t * 1.15) * PI));
          s.mat.opacity = 1 - t * t;
          s.mat.rotation = t * 2.2;
        }
      }

      const REACT_MS = 3400;
      // V4 game actions cycled on tap (standing only, per the
      // template's state-machine guidance).
      const FUN_CLIPS: [string, number][] = [
        ["Wave", 2200],
        ["Cheer", 2500],
        ["Clap", 2600],
        ["Spin", 2000],
        ["HappyHop", 2700],
        ["Point", 2800],
        ["Dance", 3200],
        ["Jump", 1500],
        ["PhotoPose", 2600],
        ["Talk", 2450],
      ];
      // Explicit tap gesture only: no invented speech, no proximity trigger.
      function triggerReaction(a: Actor): boolean {
        if(loungerRun?.actor===a&&loungerRun.state)return false;
        const now = performance.now();
        if (now < a.reactUntil) return false;
        const person = peopleRef.current.find((p) => p.id === a.person.id) ?? a.person;
        const standing =
          !a.walking &&
          person.status !== "offline" &&
          a.action !== "type" &&
          a.action !== "meet" &&
          a.action !== "rest" &&
          a.action !== "sip";
        const fun = FUN_CLIPS[a.lineIndex % FUN_CLIPS.length] ?? FUN_CLIPS[0];
        a.reactClip = standing && fun ? fun[0] : "Talk";
        a.reactStart = now;
        a.reactUntil = now + (standing && fun ? Math.max(REACT_MS, fun[1]) : REACT_MS);
        a.lineIndex++;
        if (person.status !== "offline") {
          const pos = a.root.position;
          burstSparks(
            pos.x,
            pos.y + 1.12,
            pos.z,
            person.isBoss ? 0xd9a441 : parseColor(person.color, 0xe9b949),
          );
        }
        return true;
      }
      function tapPerson(personId: number) {
        const actor = actors.find((a) => a.person.id === personId);
        // In third-person view, tapping a nearby person (boss
        // included) starts a conversation with them.
        const me = actors.find((a) => a.person.id === controlledIdRef.current) ?? bossActor;
        if (
          actor &&
          actor.person.id !== me.person.id &&
          cameraMode !== "god" &&
          propsRef.current.canControlBoss !== false &&
          Math.hypot(
            actor.root.position.x - me.root.position.x,
            actor.root.position.z - me.root.position.z,
          ) < 2.8 &&
          Math.abs(actor.root.position.y - me.root.position.y) < 1.4
        ) {
          uiRef.current.openDialogue(personId);
          return;
        }
        if (actor && triggerReaction(actor)) return;
        uiRef.current.openPersonDetail(personId);
      }

      // ---------------------------------------------------------- building
      let building: THREE.Group | null = null;
      const cameraBlockers:THREE.Mesh[]=[];
      const openMapFollowBlockers:THREE.Mesh[]=[];
      let cameraBlockerIndex:CameraBlockerIndex|undefined,openFollowIndex:CameraBlockerIndex|undefined;
      const occlusionFade=new OcclusionFadeController();
      const _occCamPos=new THREE.Vector3(),_occTargetPos=new THREE.Vector3();
      let exactCameraQueries=0,cameraMeshTests=0,cameraMaxCandidates=0;
      const collisionRay=new THREE.Raycaster();
      collisionRay.layers.enable(STATIC_PICK_LAYER);
      function geometryClearance(origin:THREE.Vector3,direction:THREE.Vector3,maxDistance:number,following=false){
        const profile=mapPlugin.cameraOcclusion;
        const source=profile?cameraBlockers:following?openMapFollowBlockers:[];
        const index=profile?cameraBlockerIndex:following?openFollowIndex:undefined;
        if(!source.length)return maxDistance;
        const candidates=index?.candidates(origin,direction,maxDistance+.15)??source;
        if(!candidates.length)return maxDistance;
        exactCameraQueries++;cameraMeshTests+=candidates.length;cameraMaxCandidates=Math.max(cameraMaxCandidates,candidates.length);
        collisionRay.set(origin,direction);collisionRay.near=.015;collisionRay.far=maxDistance+.15;
        // Raycast both sides of the actual static geometry without changing
        // any drawn object's material settings. A wall is solid from inside
        // and outside, including the stair tread, slab and rail.
        const materials=new Map<THREE.Material,THREE.Side>();
        for(const mesh of candidates)for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])
          if(!materials.has(m)){materials.set(m,m.side);m.side=THREE.DoubleSide;}
        try {
          const h=collisionRay.intersectObjects(candidates,false)[0];
          return h?Math.max(.08,Math.min(maxDistance,h.distance-(profile?.clearance??.12))):maxDistance;
        } finally {for(const [m,side] of materials)m.side=side;}
      }
      const godHidden: THREE.Object3D[] = [];
      let mapPack:MapPackIndex|null=null;
      let staticBatches:StaticMapBatches|null=null;
      const floorGroups: (THREE.Object3D | null)[] = mapPlugin.floorGroupPatterns.map(() => null);
      function applyVisibility() {
        const god = cameraMode === "god";
        for (const o of godHidden) o.visible = !god;
        floorGroups.forEach((group, floor) => {
          if (!group) return;
          group.visible = !god||displayedFloorFocus==="all"||Number(displayedFloorFocus)===floor;
        });
        ringGroup.visible = god;
        for(const o of floorSpecific) o.visible=!god||displayedFloorFocus==="all"||Number(displayedFloorFocus)===o.userData.mapFloor;
        for(const object of mountedObjects)object.root.visible=!god||displayedFloorFocus==="all"||Number(displayedFloorFocus)===object.root.userData.mapFloor;
        skyGroup.visible = surroundingsEnabled ? true : !god;
        // No global clip plane: it used to clip actors and the portal,
        // bookshelf, lobby prints and elevator when near the front wall.
        // Map plugin explicitly hides shell/backdrop nodes only.
        if(mapPack) {
          const isVisible=(o:THREE.Object3D)=>{let n:THREE.Object3D|null=o;while(n){if(!n.visible)return false;n=n.parent;}return true;};
          canvas.dataset.bundleVisibleGroups=JSON.stringify(mapPlugin.nodeGroups.map(g=>{
            let visible=0;
            for(const node of mapPack!.group(g.id))node.traverse(o=>{if(o instanceof THREE.Mesh&&isVisible(o))visible++;});
            return {id:g.id,visible};
          }));
        }
        staticBatches?.syncVisibility();
        renderer.shadowMap.needsUpdate = true;
      }

      const floorSpecific:THREE.Object3D[]=[];
      const ringGroup = new THREE.Group();
      scene.add(ringGroup);
      for (const zone of mapPlugin.zones) {
        if (!zone.ring) continue;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.42, 0.52, 40),
          new THREE.MeshBasicMaterial({
            color: 0xe9c46a,
            transparent: true,
            opacity: 0.75,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        ring.rotation.x = -PI / 2;
        ring.position.set(zone.point[0], walkHeight(zone.floor,zone.point[0],zone.point[1]) + 0.03, zone.point[1]);
        ring.userData.ownerId = `spot:${zone.id}`;
        ring.userData.mapFloor=zone.floor;floorSpecific.push(ring);
        ringGroup.add(ring);
        targets.push(ring);
      }
      ringGroup.visible = false;
      // Ground destination feedback is visual only: never registered in
      // the collision/picking target list. One ring and one billboard.
      const goalMarker=new THREE.Group();goalMarker.name="navigation:destination";goalMarker.visible=false;
      const goalRing=new THREE.Mesh(new THREE.RingGeometry(.20,.31,32),
        new THREE.MeshBasicMaterial({color:0x24d5ec,transparent:true,opacity:.86,side:THREE.DoubleSide,depthWrite:false}));
      goalRing.rotation.x=-PI/2;goalMarker.add(goalRing);
      const arrowCanvas=document.createElement("canvas");arrowCanvas.width=arrowCanvas.height=128;
      const arrowCtx=arrowCanvas.getContext("2d");
      if(arrowCtx){
        arrowCtx.beginPath();arrowCtx.moveTo(39,14);arrowCtx.lineTo(89,14);arrowCtx.lineTo(89,51);
        arrowCtx.lineTo(116,51);arrowCtx.lineTo(64,112);arrowCtx.lineTo(12,51);arrowCtx.lineTo(39,51);arrowCtx.closePath();
        arrowCtx.lineJoin="round";arrowCtx.strokeStyle="#17485a";arrowCtx.lineWidth=13;arrowCtx.stroke();
        arrowCtx.strokeStyle="#ffffff";arrowCtx.lineWidth=7;arrowCtx.stroke();
        arrowCtx.fillStyle="#2ed9ef";arrowCtx.fill();
      }
      const arrowTex=new THREE.CanvasTexture(arrowCanvas);arrowTex.colorSpace=THREE.SRGBColorSpace;
      const goalArrow=new THREE.Sprite(new THREE.SpriteMaterial({map:arrowTex,transparent:true,depthWrite:false,depthTest:true}));
      goalArrow.name="navigation:destination-arrow";goalArrow.scale.set(.72,.72,1);goalArrow.position.y=.44;goalMarker.add(goalArrow);
      scene.add(goalMarker);
      type ActionAnchor={meshHits?:readonly import("./maps/types").MapInteractionMeshHit[];station:MapStation;label:string;kind:"sit"|"work"|"coffee"|"rest";root:THREE.Group;hit:THREE.Mesh};
      const actionAnchors:ActionAnchor[]=[];
      const actionRingGeometry=new THREE.RingGeometry(.18,.24,24);
      const actionRingMaterial=new THREE.MeshBasicMaterial({color:0xffd9a6,transparent:true,opacity:.58,side:THREE.DoubleSide,depthWrite:false});
      const actionHitMaterial=new THREE.MeshBasicMaterial({visible:false});

      // Invisible click boxes for the office functions.
      for (const spot of mapPlugin.hotspots) {
        const box = new THREE.Mesh(
          BOX,
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        box.scale.set(spot.w, spot.h, spot.d);
        box.position.set(spot.x, spot.floor * FH + spot.y, spot.z);
        box.userData.ownerId = spot.id;
        box.userData.mapFloor=spot.floor;floorSpecific.push(box);
        scene.add(box);
        targets.push(box);
      }

      let taskBoards:TaskBoardDisplay|undefined;
      let officeDisplays:OfficeDisplays|undefined;
      const mountedObjects:MountedSceneObject[]=[];
      async function mountObjects() {
        // Required map props are mounted before opening character assets;
        // optional independent packs join the same bounded queue.
        await Promise.all(mapPlugin.sceneObjects.map(async def=>{
          try {
            const id=mapPlugin.id+"/"+(def.kind==="model"?def.id:def.kind);
            if(!pluginRegistry.get(id))throw new Error("场景物件插件未注册 "+id);
            const instance=await mountSceneObject(def,{scene,floorHeight:FH,targets,art,assets:assetSession,box:BOX,cylinder:CYL,takePreparedModel:id=>propsRef.current.prepared?.take("object:"+id,assetSession)});
            if(!disposed){
              if(def.kind==="model")packageLedger.note({id:def.asset.id,phase:"ready"});
              instance.root.userData.mapFloor=def.floor;mountedObjects.push(instance);applyVisibility();
            }
            else instance.unmount();
          }catch(err){
            if(!disposed)assetErrors.push(err instanceof Error?err.message:String(err));
          }
        }));
      }

      async function loadBuilding() {
        perf.mark("building-start");
        let bundleLease:AssetLease<GLTF>|undefined;
        let runtimeParses=0;
        try {
          const buildingRes=manifest!.assets.find(r=>r.id===mapPlugin.modelAsset.id);
          if (!buildingRes) throw new Error("地图模型未声明");
          const prepared=propsRef.current.prepared?.take("building",assetSession);
          const buildingJob=prepared?Promise.resolve(prepared):assetSession.acquire(buildingRes,b=>{runtimeParses++;return parseGltf(b);},{priority:100,attempts:3,dispose:dropGltf});
          // The rig is a required dependency of the selected actor on every
          // map. Start it behind the map in the same bounded queue, rather
          // than begin a second transport only after constructing furniture.
          void prepareSharedRig().catch(()=>{/* activateRoles reports the original rejection */});
          prepareCurrentRole();
          bundleLease=await buildingJob;
          const gltf=bundleLease.value;
          if(prepared)packageLedger.note({id:buildingRes.id,phase:"ready"}); // cache provenance of preflight may be unknown
          perf.mark("building-acquired");
          perf.asset("buildingPreparedReuse",!!prepared);perf.asset("buildingRuntimeParses",runtimeParses);
          perf.asset("buildingPreflightParses",propsRef.current.preflightBuildingParses??0);
          perf.asset("objectPreflightParses",propsRef.current.preflightObjectParses??0);
          canvas.dataset.preparedBuildingReused=String(!!prepared);
          canvas.dataset.buildingRuntimeParses=String(runtimeParses);
          canvas.dataset.buildingPreflightParses=String(propsRef.current.preflightBuildingParses??0);
          if(disposed) {dropGltf(gltf);bundleLease.release();return;}
            building = gltf.scene;
            building.updateMatrixWorld(true);
            const expansion=propsRef.current.worldExpansion;
            if(expansion?.compiled){
              const proof=openAuthoredDoor(building);
              const gymDoorProof=expansion.compiled.hasGym?openAuthoredGymDoor(building):null;
              const authored=new MapPackIndex(mapPlugin.id,building,mapPlugin.nodeGroups);
              const ground=authored.group("ground");
              if(ground.length!==1)throw Error("一楼扩建挂载点不唯一");
              const visual=buildExpansionVisual(expansion.compiled);annexEnvelope=visual.envelope;
              // Dynamic hinges remain in the floor hierarchy for visibility
              // and real ray-picking; never merge them into static batches.
              for(const id of doorIds){const portal=buildExpansionPortal(id,0);doorVisuals.set(id,portal);
                portal.root.traverse(o=>{if(o instanceof THREE.Mesh){dynamicDoorMeshes.add(o);o.userData.dynamicDoor=true;doorSourceMaterials.set(o,o.material);}});
                visual.root.add(portal.root);portal.setOpenness(doorController.get(id).progress);}
              ground[0]!.attach(visual.root);stepDoors(0);
              building.updateMatrixWorld(true);
              canvas.dataset.expansionDoor=JSON.stringify(proof);if(gymDoorProof)canvas.dataset.gymDoorProof=JSON.stringify(gymDoorProof);
              canvas.dataset.expansionSeats=String(expansion.compiled.slots.length);
              if(expansion.compiled.hasGym){canvas.dataset.expansionGym="true";canvas.dataset.gymStationCount=String(expansion.compiled.gymStations.length);canvas.dataset.gymBounds=JSON.stringify({x0:gymFence.gymX0,x1:gymFence.gymX1,z0:gymFence.originZ,z1:expansion.compiled.endZ});}
              // Actual mounted world-space objects, not the draft values.
              // Written once per revision for verification and diagnostics.
              canvas.dataset.expansionFurniture=JSON.stringify(visual.contents.children.map(o=>({
                id:o.name,position:o.getWorldPosition(new THREE.Vector3()).toArray(),
              })));
            }
            canvas.dataset.expansionRevision=String(expansion?.revision??0);
            let baseMeshCount=0;
            building.traverse(o=>{if(o instanceof THREE.Mesh)baseMeshCount++;});
            const artReport=applyMapArtDirection(building,mapPlugin.artDirection);
            const furnitureReport=applyMapFurniture(building,mapPlugin.artDirection);
            if(mapPlugin.id===studioId)furnishStudio(building);
            if(mapPlugin.officeDisplays){
              officeDisplays=new OfficeDisplays(building,mapPlugin.officeDisplays);
              canvas.dataset.officeDisplays=JSON.stringify(officeDisplays.snapshot());
            }
            if(mapPlugin.taskBoards?.length){
              taskBoards=new TaskBoardDisplay(building,mapPlugin.taskBoards);
              taskBoards.update(propsRef.current.taskBoardRows);
              canvas.dataset.taskBoards=JSON.stringify(taskBoards.snapshot());
            }
            canvas.dataset.mapFurniture=String(furnitureReport.replaced);
            canvas.dataset.mapTaskTv=String(furnitureReport.tv);
            canvas.dataset.mapArtDirection=artReport.id;
            canvas.dataset.mapStyledMaterials=String(artReport.changed);
            canvas.dataset.mapStyleMatches=JSON.stringify(artReport.matched);
            // Resolve internal furniture/interaction addresses in the active bundle.
            const nodeIndex=new MapPackIndex(mapPlugin.id,building,mapPlugin.nodeGroups);mapPack=nodeIndex;
            canvas.dataset.bundleAddresses=String(nodeIndex.summary().addresses);
            canvas.dataset.bundleGroups=JSON.stringify(nodeIndex.summary().groups);
            // The GLB carries 11 spot lights (KHR_lights_punctual);
            // per-fragment cost with PBR kills phone GPUs and the
            // audit's software renderer (main thread froze >30s).
            // Hemisphere + sun + envmap carry the interior instead.
            const glbLights: THREE.Object3D[] = [];
            building.traverse((o) => {
              if ((o as THREE.Light).isLight) glbLights.push(o);
            });
            for (const l of glbLights) l.parent?.remove(l);
            building.traverse((o) => {
              // Tag god-view hidden subtrees (envelope/outside, minus
              // KEEP_ windows) and per-floor groups for 1F/2F focus.
              let node: THREE.Object3D | null = o;
              let hide = false;
              let keep = false;
              while (node) {
                if (node.name.includes("KEEP_")) keep = true;
                if (mapPlugin.godHidePatterns.some((p) => node?.name.includes(p))) hide = true;
                node = node.parent;
              }
              if (o instanceof THREE.Mesh) {
                const mats0 = Array.isArray(o.material) ? o.material : [o.material];
                const profile=mapPlugin.cameraOcclusion;
                if(profile){
                  let matches=mats0.some(m=>profile.materialNameIncludes.some(q=>m.name.includes(q)));
                  for(let n:THREE.Object3D|null=o;n&&!matches;n=n.parent)matches=profile.nodeNameIncludes.some(q=>n!.name.includes(q));
                  if(matches&&!dynamicDoorMeshes.has(o))cameraBlockers.push(o);
                }else if(mats0.some(m=>!m.transparent||m.opacity>.8)&&!hide){
                  openMapFollowBlockers.push(o);
                }
                const keepMat =
                  mapPlugin.godKeepMaterialIncludes &&
                  mats0.some((m) => m.name.includes(mapPlugin.godKeepMaterialIncludes as string));
                if (hide && !keep && !keepMat) godHidden.push(o);
              }
              mapPlugin.floorGroupPatterns.forEach((pattern, floor) => {
                if (o.name.startsWith(pattern)) floorGroups[floor] = o;
              });
              if (o instanceof THREE.Mesh) {
                const mats = Array.isArray(o.material) ? o.material : [o.material];
                for (const m of mats) {
                  const std = m as THREE.MeshStandardMaterial;
                  if ("envMapIntensity" in std) {
                    // scene.environmentIntensity equivalent (three
                    // 0.161 has no such knob): per-material intensity
                    // at the source map's value, env map on all PBR.
                    std.envMapIntensity = mapPlugin.environment.envIntensity ?? 0.5;
                    if (envTex && ((std.metalness ?? 0) > 0.15 || (std.roughness ?? 1) < 0.55))
                      std.envMap = envTex;
                  }
                  // r161's alpha-to-coverage uses the real native sample
                  // mask; never enable it on blended/opaque non-mask
                  // materials or a context without verified MSAA.
                  if(alphaCoverageAllowed(nativeAA,std)){
                    std.alphaToCoverage=true;std.needsUpdate=true;coverageMaterials.add(std);
                  }
                  if (std.map)
                    std.map.anisotropy = anisotropy();
                  o.receiveShadow = !std.transparent;
                  o.castShadow = !std.transparent && !hide;
                }
              }
            });
            // Authored, small shell closures reuse the already-tuned original
            // building PBR material, no extra image/model request. They are
            // owned and disposed with this map, indexed separately from the
            // immutable base GLB and hidden only in the overview cutaway.
            for(const def of mapPlugin.cameraOcclusion?.seals??[]){
              let material:THREE.Material|undefined;
              building.traverse(o=>{if(!material&&o instanceof THREE.Mesh)material=(Array.isArray(o.material)?o.material:[o.material]).find(m=>m.name.startsWith(def.materialPrefix));});
              if(!material)throw Error("Missing interior seal material "+def.id);
              const seal=new THREE.Mesh(new THREE.BoxGeometry(def.width,def.height,def.depth),material);
              seal.name="interior-seal:"+def.id;seal.position.set(def.x,def.y,def.z);seal.receiveShadow=true;
              building.add(seal);cameraBlockers.push(seal);godHidden.push(seal);
            }
            if(mapPlugin.id===studioId){
              for(const decor of studioDecor(mapPlugin.floorHeight)){
                building.add(decor);
                floorSpecific.push(decor);
              }
            }
            canvas.dataset.mapBaseMeshes=String(baseMeshCount);
            canvas.dataset.interiorSeals=String(mapPlugin.cameraOcclusion?.seals?.length??0);
            if (mapPlugin.modelYOffset) building.position.y = mapPlugin.modelYOffset;
            scene.add(building);
            if(staticBatchEnabled(window.location.search)&&mapPlugin.staticBatchGroupIds?.length){
              // A render-only proxy outside the addressed source tree.
              // The original GLB/mesh names, picking, transforms, collision
              // and visible floor hierarchy are never replaced.
              staticBatches=new StaticMapBatches(scene,mapPlugin.staticBatchGroupIds.flatMap(id=>mapPack!.group(id)),new Set([...cameraBlockers,...dynamicDoorMeshes,...godHidden,...(taskBoards?.meshes??[]),...(officeDisplays?.meshes??[])]),mapPlugin.staticBatchCellMeters);
            }
            canvas.dataset.staticBatches=JSON.stringify(staticBatches?.report??{batches:0,sources:0,savedSubmissions:0});
          let meshCount=0;
          building.traverse(o=>{ if(o instanceof THREE.Mesh)meshCount++; });
          canvas.dataset.aaCoverageMaterials=String(coverageMaterials.size);
          canvas.dataset.mapPlugin=mapPlugin.id;
          canvas.dataset.mapMeshes=String(meshCount);
          building.updateMatrixWorld(true);
          cameraBlockerIndex=new CameraBlockerIndex(cameraBlockers);
          if(openMapFollowBlockers.length)openFollowIndex=new CameraBlockerIndex(openMapFollowBlockers);
          canvas.dataset.cameraCollisionMeshes=String(cameraBlockers.length);
          canvas.dataset.followCollisionMeshes=String(mapPlugin.cameraOcclusion?cameraBlockers.length:openMapFollowBlockers.length);
          canvas.dataset.cutawayHidden=String(godHidden.length);
          canvas.dataset.mapLoaded="true";
          applyVisibility();
          renderer.shadowMap.needsUpdate = true;
          // Active map first: role texture/prop downloads do not compete
          // with the first useful building frame.
          perf.mark("building-mounted");
          await mountObjects();
          perf.mark("objects-mounted");
          mapPrepared=assetErrors.length===0;
          if(!disposed)void activateRoles();
        } catch(err) {
          dropPrimaryInputs();
          if(bundleLease&&bundleLease.value.scene.parent!==scene){
            officeDisplays?.dispose();officeDisplays=undefined;
            taskBoards?.dispose();taskBoards=undefined;
            try{dropGltf(bundleLease.value);}finally{bundleLease.release();building=null;}
          }
          if(disposed)return;
          canvas.dataset.assetFailures="1";
          failWorld(err instanceof Error?err.message:String(err));
          uiRef.current.setLoadStatus({stage:"failed",loaded:0,total:0,attempt:3,
            detail:err instanceof Error?err.message:String(err)});
        }
      }
      void loadBuilding();

      // ---------------------------------------------------------- behaviour
      const {stations:S,npc:ALL_STATIONS,player:playerStations,homeStation,assign} =
        legacyStations(mapPlugin);
      for(const def of mapPlugin.interactions??[]){
        const station=playerStations.find(s=>s.id===def.stationId);
        if(!station)continue;
        const root=new THREE.Group();
        root.name="action:"+station.id;
        root.position.set(station.lounger?.mounted.x??station.x,stationY(station)+(def.markerHeight??Math.max(.52,(station.seatLift??.29)+.28)),station.lounger?.mounted.z??station.z);
        root.visible=false;
        const ring=new THREE.Mesh(actionRingGeometry,actionRingMaterial);
        ring.rotation.x=-PI/2;root.add(ring);
        const hit=new THREE.Mesh(BOX,actionHitMaterial);
        hit.scale.set(.55,.22,.55);hit.userData.ownerId="act:"+station.id;
        hit.userData.mapFloor=station.floor;root.add(hit);targets.push(hit);
        scene.add(root);actionAnchors.push({station,label:def.label,kind:def.kind,root,hit,meshHits:def.meshHits});
      }
      const gymVisits=new Map<number,{station:MapStation;deadline:number;arrived:boolean}>();
      function enter(a: Actor, st: MapStation) {
        a.dest = st;
        a.action = supportedStationAction(mapPlugin.id,st.action,st);
        a.walking = false;
        a.path = [];
        a.departureAnchor=null;a.stuckRecoveries=0;
        const status =
          peopleRef.current.find((q) => q.id === a.person.id)?.status ?? a.person.status;
        const atHome = st.id === homeStation(a.person).id;
        a.hold =
          status === "idle" && atHome
            ? 6 + ((a.person.id * 2.37 + a.seq * 1.13) % 8)
            : 5 + ((a.person.id * 1.73 + a.seq * 0.73) % 6);
        if(st.gymActivity){
          a.hold=15+((a.person.id*2.37+a.seq*.73)%5);
          const visit=gymVisits.get(a.person.id);if(visit?.station.id===st.id&&!visit.arrived){visit.arrived=true;visit.deadline=performance.now()+30_000;}
        }
        a.heading = st.yaw;
        // Scene activity: at a stand destination, do what that place is
        // for (sip at cafe, photo at lookout, greet at entry...) instead
        // of idling. Real seat/work actions keep their own clips.
        if (a.action === "stand" && status !== "offline") {
          const act = resolveSceneActivity(sceneActivitiesForMap(mapPlugin.id), st.zone);
          a.actionClip = SCENE_ACTIVITY_CLIP[act];
          a.actionUntil = performance.now() + Math.min(a.hold, 6) * 1000;
          if (act === "chat") a.chatUntil = performance.now() + Math.min(a.hold, 6) * 1000;
        }
        a.stuckT = 0;
        a.arrivalRetries = 0;
        a.root.position.set(st.x,stationY(st),st.z);
        a.root.rotation.y = st.yaw;
      }
      function activeCardroom(){
        const r=cardroom.roundRef.current;
        return roundOpen(r)&&r!.revision===propsRef.current.worldExpansion?.revision&&r!.actorId===controlledIdRef.current?r:null;
      }
      function desiredStations() {
        const positions=assign(peopleRef.current,flagsRef.current);
        const now=performance.now();
        for(const [id,visit] of gymVisits){
          const p=peopleRef.current.find(p=>p.id===id);
          if(now>=visit.deadline||!p||p.status!=="idle"&&p.status!=="slacking"||id===controlledIdRef.current||activeCardroom()){gymVisits.delete(id);continue;}
          positions.set(id,visit.station);
        }
        const r=activeCardroom();
        if(r)for(const slot of r.seats){
          const person=peopleRef.current.find(p=>p.id===slot.actorId);
          if(slot.robot&&person?.status!=="idle"&&person?.status!=="slacking")continue;
          const station=ALL_STATIONS.find(s=>s.id==="annex-seat-"+slot.seatId);
          if(station)positions.set(slot.actorId,station);
        }
        return positions;
      }
      function loungerClipLengths(a:Actor){
        const clips:Partial<Record<LoungerClip,number>>={};
        for(const name of LOUNGER_CLIPS){const clip=a.clips?.get(name)?.getClip();if(clip)clips[name]=clip.duration;}
        return clips;
      }
      function loungerSupported(a:Actor,station:MapStation){
        const p=station.lounger,role=getRolePlugin(a.person);
        if(!p||propsRef.current.canControlBoss!==true||propsRef.current.autonomyOwner!==true||
          !role||!a.model||!a.mixer||!station.loungerRoleIds?.includes(role.id))return false;
        // Validate against the actual loaded role clips and the actual
        // authored approach station, rather than assuming arbitrary model support.
        return station.action==="stand"&&!station.seatApproach&&
          Math.hypot(p.approach.x-station.x,p.approach.z-station.z,p.approach.y-stationY(station))<1e-5&&
          Math.abs(Math.atan2(Math.sin(p.approach.heading-station.yaw),Math.cos(p.approach.heading-station.yaw)))<1e-5&&
          free(station.floor,p.approach.x,p.approach.z,BODY_R)&&validateLoungerPlan(p,loungerClipLengths(a));
      }
      function inLoungerReservation(plan:LoungerPlan,x:number,y:number,z:number){
        if(Math.abs(y-plan.approach.y)>1.05)return false;
        for(const path of [plan.mountPath,plan.exitPath]){
          for(let i=1;i<path.length;i++){
            const a=path[i-1]!.pose,b=path[i]!.pose,dx=b.x-a.x,dz=b.z-a.z,den=dx*dx+dz*dz;
            const t=den>1e-10?clamp(((x-a.x)*dx+(z-a.z)*dz)/den,0,1):0;
            if(Math.hypot(x-a.x-dx*t,z-a.z-dz*t)<.58)return true;
          }
        }
        return false;
      }
      function reservedLoungerBlocks(a:Actor,x:number,y:number,z:number){
        return !!loungerRun&&loungerRun.actor!==a&&inLoungerReservation(loungerRun.plan,x,y,z);
      }
      function loungerClear(a:Actor,p:LoungerPlan){
        return !actors.some(other=>other!==a&&(
          inLoungerReservation(p,other.root.position.x,other.root.position.y,other.root.position.z)||
          !!other.dest&&inLoungerReservation(p,other.dest.x,stationY(other.dest),other.dest.z)));
      }
      function stationBlocked(a: Actor, st: MapStation): boolean {
        if(reservedLoungerBlocks(a,st.x,stationY(st),st.z))return true;
        if(st.lounger&&(!loungerSupported(a,st)||!loungerClear(a,st.lounger)))return true;
        if(!exclusiveStation(mapPlugin.id,st))return false;
        const desired=desiredStations();
        const conflict=(other:MapStation|null|undefined)=>!!other&&stationsConflict(mapPlugin.id,other,st);
        const ownDesired=conflict(desired.get(a.person.id));
        for(const other of actors){
          if(other===a)continue;
          const otherControlled=control.active&&control.actorId===other.person.id;
          // A real seat/interaction remains exclusive during approach and
          // use. Mere standing, walking past, or overlapping is not a claim.
          if(otherControlled&&conflict(control.destination))return true;
          if(!otherControlled&&conflict(desired.get(other.person.id))&&
              (!ownDesired||other.person.id<a.person.id))return true;
          const heldStation=other.dest;
          if(heldStation&&conflict(heldStation)&&(other.walking||
              ((other.action!=="stand"||heldStation.gymActivity)&&Math.abs(other.root.position.y-stationY(heldStation))<1&&
              Math.hypot(other.root.position.x-heldStation.x,other.root.position.z-heldStation.z)<.5)))return true;
        }
        return false;
      }
      // The path planner exempts its exact seat endpoint within free()
      // seat radius. Keep that same fixed endpoint for each physical step;
      // replacing it with the moving position trapped NPCs in the expanded
      // chair collider as soon as they left the real box.
      function npcDepartureIgnore(a:Actor):Pt[]{
        const p=a.root.position,anchor=a.departureAnchor;
        if(!anchor)return [];
        if(Math.abs(p.y-walkHeight(anchor.floor,p.x,p.z))>.1||Math.hypot(p.x-anchor.x,p.z-anchor.z)>.95||
            free(anchor.floor,p.x,p.z,BODY_R)){
          a.departureAnchor=null;return [];
        }
        return [[anchor.x,anchor.z]];
      }
      function npcMotionIgnore(a:Actor,proposedX=a.root.position.x,proposedZ=a.root.position.z):Pt[]{
        const p=a.root.position,departure=npcDepartureIgnore(a),anchor=a.departureAnchor;
        // Bounds apply to the proposed step as well as its origin. A fixed
        // seat exemption cannot carry a character beyond the departure radius.
        const ignore:Pt[]=anchor&&Math.hypot(proposedX-anchor.x,proposedZ-anchor.z)>.95?[]:departure;
        if(a.dest&&Math.abs(p.y-walkHeight(a.dest.floor,p.x,p.z))<.1)ignore.push([a.dest.x,a.dest.z]);
        return ignore;
      }
      function travel(a: Actor, st: MapStation): boolean {
        const p = a.root.position;
        const patrol=a.patrol;patrol.travelAttempts++;
        const fail=(reason:"targetBlocked"|"occupied"|"noRoute")=>{
          patrol[reason]++;patrol.lastFailure=reason;return false;
        };
        if (!free(st.floor, st.x, st.z, BODY_R, [[st.x, st.z]])) return fail("targetBlocked");
        if (stationBlocked(a, st)) return fail("occupied");
        let departure=npcDepartureIgnore(a);
        // A forced task can interrupt the approach to a seat before enter()
        // runs. Its current point may be in the expanded seat collider but
        // outside the authored seat itself, so snapping the exemption to p
        // cannot open an exit. Reuse only that actual old station endpoint.
        if(!departure.length&&a.dest){
          const previous=a.dest;
          const old=ALL_STATIONS.find(s=>s.id===previous.id&&s.floor===previous.floor&&
            s.x===previous.x&&s.z===previous.z);
          if(old&&Math.abs(p.y-walkHeight(old.floor,p.x,p.z))<.1&&Math.hypot(p.x-old.x,p.z-old.z)<.95&&
              !free(old.floor,p.x,p.z,BODY_R)&&!free(old.floor,old.x,old.z,BODY_R)&&
              free(old.floor,old.x,old.z,BODY_R,[[old.x,old.z]])&&
              free(old.floor,p.x,p.z,BODY_R,[[old.x,old.z]])){
            a.departureAnchor={x:old.x,z:old.z,floor:old.floor};
            departure=npcDepartureIgnore(a);
          }
        }
        const path = routeWithSeatAccess({ x: p.x, y: p.y, z: p.z }, st,!a.walking?a.dest:null,departure);
        if (!path.length) return fail("noRoute");
        patrol.travelStarted++;patrol.lastFailure=null;
        const floor=clamp(Math.round(p.y/FH),0,mapPlugin.floors-1);
        if(!departure.length&&Math.abs(p.y-walkHeight(floor,p.x,p.z))<.1&&
            !free(floor,p.x,p.z,BODY_R)&&free(floor,p.x,p.z,BODY_R,[[p.x,p.z]])){
          a.departureAnchor={x:p.x,z:p.z,floor};
        }
        a.stuckRecoveries=0;
        a.dest = st;
        a.action = supportedStationAction(mapPlugin.id,st.action,st);
        a.path = path;
        a.walking = true;
        a.hold = 0;
        a.anchorX = p.x;
        a.anchorZ = p.z;
        a.stuckT = 0;
        return true;
      }
      // Only the server's currently leased, validated intention is executable.
      // No generated coordinates, scripts, arbitrary commands or fabricated speech.
      type FreeRound={id:string;actor:Actor;station:MapStation;phase:"claim"|"moving"|"finish";action:AutonomyCommand["action"];startX:number;startZ:number;startY:number;companionId?:number};
      let freeRound:FreeRound|null=null;
      let lastFreeRound="";
      let autonomyMoves=0;canvas.dataset.autonomyMoves="0";
      function endFreeRound(){
        if(!freeRound)return;
        const a=freeRound.actor;
        if(freeRound.phase!=="claim")a.graceUntil=0;
        if(freeRound.phase!=="finish"&&freeRound.action==="chat")a.chatUntil=0;
        if(freeRound.phase==="moving"&&a.walking&&a.dest?.id===freeRound.station.id&&!(control.active&&control.actorId===a.person.id)){
          a.path=[];a.walking=false;a.dest=null;a.action="stand";
        }
        if(freeRound.phase!=="claim")a.hold=Math.max(a.hold,2);
        freeRound=null;
      }
      function reportFree(cmd:AutonomyCommand,status:AutonomyReceipt["status"],extra:Partial<AutonomyReceipt>={}){
        return propsRef.current.onAutonomyReport?.({id:cmd.id,mapId:cmd.mapId,status,...extra})??Promise.resolve(false);
      }
      function freeRoundAvailable(cmd:AutonomyCommand){
        const p=propsRef.current,latest=p.autonomyCommand;
        const person=peopleRef.current.find(q=>q.id===cmd.memberId);
        return !disposed&&worldReported&&p.worldActive&&!p.worldHold&&p.canControlBoss!==false&&p.autonomyOwner===true&&
          p.autonomyEnabled===true&&latest?.id===cmd.id&&latest.memberId===cmd.memberId&&latest.mapId===cmd.mapId&&
          latest.action===cmd.action&&latest.preferredZone===cmd.preferredZone&&latest.expiresAt===cmd.expiresAt&&
          cmd.mapId===mapPlugin.id&&Date.now()<cmd.expiresAt&&
          person&&(person.status==="idle"||person.status==="slacking")&&p.controlledId!==cmd.memberId&&
          !(control.active&&control.actorId===cmd.memberId)&&dialogueMemberId!==cmd.memberId&&!dialogueRef.current&&
          !(p.attentionCount??0)&&!flagsRef.current.bossDeveloping;
      }
      // An idle Talk clip alone is not conversation. Require a visible,
      // stationary, actually nearby non-controlled companion on the same
      // walkable floor, with a clear horizontal sight line.
      function chatCompanion(a:Actor,st:MapStation,wanted?:number){
        return actors.find(other=>{
          if(other===a||other.person.id===propsRef.current.controlledId||
             other.person.id===dialogueMemberId||(wanted!==undefined&&other.person.id!==wanted)||
             !other.model?.visible||!other.root.visible||other.walking||
             (other.action!=="stand"&&other.action!=="rest"))return false;
          const p=peopleRef.current.find(q=>q.id===other.person.id);
          if(!p||(p.status!=="idle"&&p.status!=="slacking"))return false;
          const pos=other.root.position,d=Math.hypot(pos.x-st.x,pos.z-st.z);
          return Math.abs(pos.y-stationY(st))<.20&&d>=.65&&d<=2.1&&
            clearLine(st.floor,st.x,st.z,pos.x,pos.z,[[st.x,st.z],[pos.x,pos.z]]);
        });
      }
      function stepFreeRound(ms:number){
        const p=propsRef.current,cmd=p.autonomyCommand;
        if(!p.worldActive||!worldReported){endFreeRound();return;}
        if(!cmd||!p.autonomyOwner||!p.autonomyEnabled||cmd.mapId!==mapPlugin.id||Date.now()>=cmd.expiresAt){
          endFreeRound();return;
        }
        const a=actors.find(actor=>actor.person.id===cmd.memberId);
        const person=peopleRef.current.find(q=>q.id===cmd.memberId);
        const unavailable=!a||!a.model||!person||!freeRoundAvailable(cmd);
        if(unavailable){
          if(lastFreeRound!==cmd.id||freeRound?.phase==="moving"||freeRound?.phase==="claim"){lastFreeRound=cmd.id;void reportFree(cmd,"cancelled",{detail:"成员不可用、正在处理事务或由主人操作；未确认行动。"});}
          endFreeRound();return;
        }
        if(freeRound&&freeRound.id!==cmd.id)endFreeRound();
        if(!a||!person)return;
        if(!freeRound&&lastFreeRound!==cmd.id&&cmd.status==="planned"&&!flagsRef.current.paused){
          lastFreeRound=cmd.id;
          const home=homeStation(a.person);
          const choices=cmd.action==="work"?(person.status==="idle"&&home.action==="type"&&home.id!==S.coffeeBack.id?[home]:[]):
            cmd.action==="rest"?S.sofa.filter(st=>st.action==="rest"&&st.seatApproach!==undefined):
            cmd.action==="coffee"?[S.coffeeBack,...S.coffeeStools].filter(st=>st.action==="sip"&&(st.seatLift===undefined||st.seatApproach!==undefined)):
            S.wander.filter(st=>st.action==="stand"&&st.zone!=="boss");
          const candidates=choices.filter(st=>(cmd.action!=="chat"||!!chatCompanion(a,st))&&(!cmd.preferredZone||st.zone===cmd.preferredZone)&&(cmd.action!=="walk"||Math.hypot(a.root.position.x-st.x,a.root.position.z-st.z,a.root.position.y-stationY(st))>.35)&&!stationBlocked(a,st)&&free(st.floor,st.x,st.z,BODY_R,[[st.x,st.z]])&&
            (Math.hypot(a.root.position.x-st.x,a.root.position.z-st.z)<.07 && Math.abs(a.root.position.y-stationY(st))<.12 ||
             routeWithSeatAccess({x:a.root.position.x,y:a.root.position.y,z:a.root.position.z},st,!a.walking?a.dest:null).length>0));
          const station=candidates.sort((x,y)=>Math.hypot(a.root.position.x-x.x,a.root.position.z-x.z,a.root.position.y-stationY(x))-Math.hypot(a.root.position.x-y.x,a.root.position.z-y.z,a.root.position.y-stationY(y)))[0];
          if(!station){void reportFree(cmd,"failed",{detail:cmd.action==="chat"?"没有可达安全站点旁的同层空闲可聊成员；未发言。":"当前地图没有可达、空闲且支持该动作的安全锚点；未执行。"});return;}
          const companionId=cmd.action==="chat"?chatCompanion(a,station)?.person.id:undefined;
          const round:FreeRound={id:cmd.id,actor:a,station,phase:"claim",action:cmd.action,startX:a.root.position.x,startZ:a.root.position.z,startY:a.root.position.y,companionId};freeRound=round;
          void reportFree(cmd,"executing",{station:station.id,zone:station.zone}).then(accepted=>{
            if(disposed||freeRound!==round||!accepted){if(freeRound===round)endFreeRound();return;}
            if(!freeRoundAvailable(cmd)||flagsRef.current.paused||propsRef.current.paused){
              void reportFree(cmd,"cancelled",{detail:"执行回执返回时主人、场景、控制角色或任务状态已变化；未启动移动。"});endFreeRound();return;
            }
            if(cmd.action==="chat"&&(companionId===undefined||!chatCompanion(a,station,companionId))){
              void reportFree(cmd,"failed",{detail:"附近空闲同伴已离开；未发言。"});endFreeRound();return;
            }
            const freshPerson=peopleRef.current.find(q=>q.id===cmd.memberId);
            if(!freshPerson){endFreeRound();return;}
            const same=Math.hypot(a.root.position.x-station.x,a.root.position.z-station.z)<.07&&Math.abs(a.root.position.y-stationY(station))<.12;
            if(same&&!stationBlocked(a,station))enter(a,station);
            else if(!travel(a,station)){void reportFree(cmd,"failed",{detail:"实际导航无法进入所选锚点，未执行。"});endFreeRound();return;}
            round.phase="moving";
            canvas.dataset.autonomyMoves=String(++autonomyMoves);
            a.graceStatus=freshPerson.status;a.graceUntil=performance.now()+Math.max(0,cmd.expiresAt-Date.now());
            a.reactUntil=0;
          });
          return;
        }
        const round=freeRound;
        if(!round||round.phase!=="moving"||round.actor!==a)return;
        if(a.dest?.id!==round.station.id){
          void reportFree(cmd,"failed",{detail:"导航目标发生冲突，未确认到达。"});endFreeRound();return;
        }
        if(!a.walking&&Math.hypot(a.root.position.x-round.station.x,a.root.position.z-round.station.z)<.08&&Math.abs(a.root.position.y-stationY(round.station))<.13){
          if(round.action==="walk"&&Math.hypot(a.root.position.x-round.startX,a.root.position.z-round.startZ,a.root.position.y-round.startY)<.30){void reportFree(cmd,"failed",{detail:"未观察到实际散步位移，未确认完成。"});endFreeRound();return;}
          if(round.action==="chat"){
            if(round.companionId===undefined||!chatCompanion(a,round.station,round.companionId)){
              a.chatUntil=0;void reportFree(cmd,"failed",{detail:"到达时同层空闲同伴已离开或被遮挡；未发言。"});endFreeRound();return;
            }
            a.chatUntil=ms+6000;
          }
          const clip=a.clipName;
          if(round.action==="walk"&&clip!=="Idle"||round.action==="chat"&&clip!=="Talk"||
            round.action==="work"&&clip!=="Typing"||round.action==="coffee"&&clip!=="Coffee"||
            round.action==="rest"&&clip!=="LoungeIdle"&&clip!=="SitDown")return;
          round.phase="finish";
          void reportFree(cmd,"completed",{station:round.station.id,zone:round.station.zone}).then(ok=>{
            if(!ok&&freeRound===round){void reportFree(cmd,"failed",{detail:"完成回执未获确认，未计为实际完成。"});}
            if(freeRound===round)endFreeRound();
          });
        }
      }
      function wanderOptions(a: Actor): MapStation[] {
        const taken = new Set(actors.filter((b) => b !== a).map((b) => b.dest?.id));
        const p = a.person;
        const allowed = ALL_STATIONS.filter((st) => {
          if(st.id.startsWith("annex-seat-")&&st.zone==="cardroom")return false; // explicit cardroom invitations reserve these seats
          if ((exclusiveStation(mapPlugin.id,st)&&taken.has(st.id)) || st.id === a.dest?.id) return false;
          if (st.id === mapPlugin.spawn.id) return p.isBoss;
          // Own station only: nobody idles in a colleague's seat, so
          // the owner never comes back to a doubled-up chair.
          if (st.id.startsWith("desk-seat-"))
            return p.kind === "desk" && st.id === `desk-seat-${p.deskIndex}`;
          if (st.id === S.bossSeat.id || st.id === S.bossBoard.id) return p.isBoss;
          if (st.id === S.designSeat.id) return p.kind === "design";
          if (st.id === S.coffeeBack.id) return p.kind === "coffee";
          if (p.isBoss) return true;
          if (st.zone === "boss") return false;
          return true;
        });
        return allowed;
      }
      function nextWander(a: Actor) {
        a.patrol.wanderCalls++;
        const opts=wanderOptions(a),home=homeStation(a.person);
        if(!opts.length)a.patrol.noOptions++;
        const preferHome=rng()<(a.person.isBoss ? .3 : .4);
        for(let tries=0;tries<7&&opts.length;tries++){
          a.seq++;
          const homeIndex=tries===0&&preferHome?opts.findIndex(st=>st.id===home.id):-1;
          const [st]=opts.splice(homeIndex>=0?homeIndex:Math.floor(rng()*opts.length),1);
          if(st&&travel(a,st.id===home.id?home:st)){a.patrol.wanderStarted++;return;}
        }
        // Distinct candidates per retry: a blocked desk cannot consume
        // seven attempts or starve every subsequent patrol.
        a.patrol.wanderFailures++;
        a.hold=2.5;
      }

      // Last-time scene state, per map plugin, in this browser:
      // everyone's spot/action/status, camera, view mode. Restoring
      // is deliberately forgiving — a saved spot is honoured unless
      // it is outside the map or someone else is standing on it, and
      // saving merges instead of replacing (a rebuild with a partial
      // roster used to erase everyone else's saved spot).
      const savedScene = loadSavedSceneState(mapPlugin.id);
      const savedGod = (savedScene.viewVersion ?? 0) >= 3 ? savedScene.god : undefined;
      let persistedCamera:SavedManualCamera|undefined;
      function savePositions() {
        // A partial/failed world or a read-only visitor must not overwrite
        // the last successfully opened owner's position with defaults.
        if(!propsRef.current.worldActive||!worldReported||propsRef.current.canControlBoss===false)return;
        try {
          const existing = loadSavedSceneState(mapPlugin.id);
          const expansionRevision=propsRef.current.worldExpansion?.revision??0;
          // A transitional base-map render on cold reload cannot erase a
          // newer gym/cardroom save before its trusted snapshot mounts.
          if(mapPlugin.id==="y2-office"&&!canSaveExpansionState(existing.expansionRevision,expansionRevision))return;
          const people: Record<string, SavedSpot> = { ...(existing.people ?? {}) };
          const peopleById:Record<string,SavedSpot>={...(existing.peopleById??{})};
          for (const a of actors) {
            const person =
              peopleRef.current.find((q) => q.id === a.person.id) ?? a.person;
            const safe=loungerRun?.actor===a&&loungerRun.state?sampleLounger(loungerRun.state).restoreRoot:null;
            const spot:SavedSpot={
              x:safe?.x??a.root.position.x,y:safe?.y??a.root.position.y,z:safe?.z??a.root.position.z,yaw:safe?.heading??a.heading,
              dest: safe?null:a.dest?.id??null,
              action: safe||a.walking ? "stand" : a.action,
              status: person.status,
              walking:!safe&&(a.walking||(control.active&&control.actorId===a.person.id&&control.moving)),
            };
            people[a.person.name]=spot;peopleById[String(a.person.id)]=spot;
          }
          const state: SavedSceneState = {
            at: Date.now(),
            ...(mapPlugin.id==="y2-office"?{expansionRevision}:{}),
            people,peopleById,
            viewMode: cameraMode,
            viewVersion: 4,
            controlledId: controlledActor().person.id,
            controlledManual:control.active&&control.actorId===controlledActor().person.id,
            // Legacy fields remain readable; the independent saved pose
            // is authoritative for new clients.
            cam: persistedCamera?{yaw:persistedCamera.yaw,el:persistedCamera.elevation,dist:persistedCamera.distance,
              zoomDistance:persistedCamera.zoomDistance}:existing.cam,
            god: persistedCamera?{x:persistedCamera.target[0],y:persistedCamera.target[1],z:persistedCamera.target[2],
              yaw:persistedCamera.yaw+PI,el:persistedCamera.elevation,dist:persistedCamera.distance,autoFit:false,focus:displayedFloorFocus}:existing.god,
            manualCamera:persistedCamera??existing.manualCamera,
          };
          window.localStorage.setItem(sceneStateKey(mapPlugin.id), JSON.stringify(state));
        } catch {
          // Storage unavailable: the office still opens.
        }
      }

      // Control state: the owner drives the selected person with
      // ground clicks or keys; explicit destinations stay under owner control
      // (camera keeps following). Bottom avatar menu switches person.
      const control = {
        active: false,
        actorId: controlledIdRef.current,
        lastInputAt: 0,
        everControlled: false,
        moving: false,
        running:false,
        manualSpeed:0,
        locomotion:{grace:0,speed:0},
        path:[] as PathPt[],
        destination:null as WalkStation|null,
        startAnchor:null as Pt|null,
        pose:false,
        seatTransition:false,
        persistent:false,
        blockedFor:0,
        targetLabel:"",
      };
      const notifyNavigation=(text:string)=>{
        if(propsRef.current.worldActive)uiRef.current.setNavigationNotice({text,at:performance.now()});
      };
      function clearManualDestination(keepPendingLounger=false){
        if(!keepPendingLounger&&loungerRun&&!loungerRun.state){loungerRun=null;publishLounger();}
        control.path=[];control.destination=null;control.blockedFor=0;control.targetLabel="";
        control.pose=false;control.seatTransition=false;control.locomotion={grace:0,speed:0};goalMarker.visible=false;canvas.dataset.navigationState="idle";
      }
      function publishLounger(completed?:LoungerRuntime){
        const run=loungerRun??completed;
        if(!run){
          uiRef.current.setLoungerUi(null);
          canvas.dataset.loungerPhase="idle";canvas.dataset.loungerOccupied="false";
          delete canvas.dataset.loungerPhysical;delete canvas.dataset.loungerPresentation;delete canvas.dataset.loungerRestore;delete canvas.dataset.loungerClips;return;
        }
        const state=run.state,frame=state?sampleLounger(state):null;
        const phase=frame?.phase??"approaching",exiting=frame?.exitRequested??false;
        uiRef.current.setLoungerUi(old=>phase==="done"?null:old?.phase===phase&&old.exiting===exiting?old:{phase,exiting});
        canvas.dataset.loungerChair=run.station.id;
        canvas.dataset.loungerPhase=phase;
        canvas.dataset.loungerOccupied=String(phase!=="done");
        if(frame){
          canvas.dataset.loungerPhysical=JSON.stringify(frame.physicalRoot);
          canvas.dataset.loungerPresentation=JSON.stringify(frame.presentationRoot);
          canvas.dataset.loungerRestore=JSON.stringify(frame.restoreRoot);
          canvas.dataset.loungerClips=JSON.stringify(frame.clips);
        }else{
          delete canvas.dataset.loungerPhysical;delete canvas.dataset.loungerPresentation;delete canvas.dataset.loungerRestore;delete canvas.dataset.loungerClips;
        }
      }
      function queueLoungerExit(after?:()=>void,replace=false){
        const run=loungerRun;
        if(!run?.state)return false;
        if(after||replace)run.afterExit=after;
        if(!run.state.exitRequested){run.state=requestLoungerExit(run.state);}
        publishLounger();return true;
      }
      function beginLoungerAtAnchor(a:Actor,station:MapStation){
        const run=loungerRun,p=station.lounger;
        if(!p||!run||run.actor!==a||run.station.id!==station.id||run.state||
          propsRef.current.canControlBoss!==true||propsRef.current.autonomyOwner!==true||!propsRef.current.worldActive||controlledIdRef.current!==a.person.id||
          !loungerSupported(a,station)||!loungerClear(a,p)||!free(station.floor,a.root.position.x,a.root.position.z,BODY_R)){
          loungerRun=null;publishLounger();return false;
        }
        // Ordinary navigation has already accepted the exact last floor
        // microstep. Orient at the authored interaction yaw, as for other
        // explicit interactions; never move the physical root to the chair.
        a.heading=station.yaw;a.root.rotation.y=a.heading;
        const state=beginLounger(p,motionPose(a),{owner:true,arrived:true,reserved:true,clips:loungerClipLengths(a)});
        if(!state){loungerRun=null;publishLounger();return false;}
        run.state=state;
        a.walking=false;a.path=[];a.dest=null;a.action="stand";a.departureAnchor=null;
        a.graceUntil=0;a.reactUntil=0;a.actionUntil=0;a.chatUntil=0;a.greetUntil=undefined;
        a.modelLift=0;a.seatFwd=0;a.stairVisualLift=0;
        control.moving=false;control.running=false;control.pose=false;control.seatTransition=false;
        control.persistent=true;control.destination=null;
        previousMotion.delete(a.person.id);
        canvas.dataset.navigationState="interacting";
        publishLounger();savePositions();return true;
      }
      function clearLoungerMixer(run:LoungerRuntime){
        const a=run.actor;
        if(!a.mixer||!a.clips)return;
        // Reset the exact-sampled actions so ordinary role animation can
        // continue from a stable standing frame instead of a held clip.
        a.mixer.stopAllAction();run.clipsActive.clear();run.samplerOwned=false;
        const idle=a.clips.get("Idle");
        if(idle){idle.reset().setLoop(THREE.LoopRepeat,Infinity).setEffectiveWeight(1).setEffectiveTimeScale(1).play();a.clipName="Idle";}
        else a.clipName=undefined;
      }
      function stepLounger(dt:number){
        const run=loungerRun;
        if(!run)return;
        if(!run.state){if(propsRef.current.canControlBoss!==true||propsRef.current.autonomyOwner!==true||!propsRef.current.worldActive)clearManualDestination();return;}
        if(propsRef.current.canControlBoss!==true||propsRef.current.autonomyOwner!==true||!propsRef.current.worldActive||controlledIdRef.current!==run.actor.person.id)queueLoungerExit();
        const prior=run.state.phase;
        run.state=advanceLounger(run.state,dt);
        const frame=sampleLounger(run.state),a=run.actor;
        a.root.position.set(frame.physicalRoot.x,frame.physicalRoot.y,frame.physicalRoot.z);
        a.heading=frame.physicalRoot.heading;a.root.rotation.y=a.heading;
        if(frame.phase!=="done"){
          if(prior!==frame.phase)publishLounger();
          return;
        }
        a.visualPose=frame.presentationRoot;
        a.walking=false;a.path=[];a.dest=null;a.action="stand";a.hold=2;
        a.modelLift=0;a.seatFwd=0;a.tailLiftCurrent=0;a.stairVisualLift=0;
        previousMotion.delete(a.person.id);
        if(run.samplerOwned)clearLoungerMixer(run);
        if(a.model){a.model.position.set(frame.presentationRoot.x,frame.presentationRoot.y,frame.presentationRoot.z);a.model.rotation.y=frame.presentationRoot.heading;}
        loungerRun=null;
        clearManualDestination();control.moving=false;control.running=false;
        canvas.dataset.navigationState="arrived";
        publishLounger(run);savePositions();
        const after=run.afterExit;
        if(after&&propsRef.current.worldActive&&propsRef.current.canControlBoss===true&&propsRef.current.autonomyOwner===true)after();
        else if(control.active&&control.actorId!==controlledIdRef.current)releaseControl();
      }
      function renderLounger(run:LoungerRuntime){
        const state=run.state,a=run.actor;
        if(!state||!a.model||!a.mixer||!a.clips)return;
        const frame=sampleLounger(state);
        if(perf.enabled){poseUpdates++;mixerUpdates++;}
        const tail=a.model.getObjectByName("Tail1");
        if(tail&&a.tailUnadjusted)tail.quaternion.copy(a.tailUnadjusted);
        a.tailUnadjusted=undefined;a.tailLiftCurrent=0;
        if(!run.samplerOwned){a.mixer.stopAllAction();run.samplerOwned=true;}
        const nextNames=new Set<string>(frame.clips.map(clip=>clip.clip));
        for(const name of run.clipsActive)if(!nextNames.has(name))a.clips.get(name)?.stop();
        for(const sample of frame.clips){
          const action=a.clips.get(sample.clip);
          if(!action)continue; // all verified before state can start
          if(!run.clipsActive.has(sample.clip))action.reset().play();
          action.stopFading().stopWarping();
          action.enabled=true;action.paused=true;action.clampWhenFinished=true;
          action.setLoop(THREE.LoopOnce,1);action.setEffectiveTimeScale(0);action.setEffectiveWeight(sample.weight);
          action.time=sample.time;
        }
        run.clipsActive=nextNames;
        // Explicit frames and exact mixer weights, no dynamic fade and
        // no generic modelLift/seatFwd or extra GLB Root translation.
        a.model.position.set(frame.presentationRoot.x,frame.presentationRoot.y,frame.presentationRoot.z);
        a.model.rotation.y=frame.presentationRoot.heading;
        a.modelLift=0;a.seatFwd=0;a.visualPose=frame.presentationRoot;
        a.rig.visible=false;a.cup.visible=false;a.ringMat.opacity=0;
        if(a.coffeeMug)a.coffeeMug.visible=false; // high-lounger poses need both arms; expiry remains unchanged.
        a.clipName=frame.clips.reduce((winner,v)=>v.weight>winner.weight?v:winner).clip;
        a.mixer.update(0);
        canvas.dataset.loungerPresentation=JSON.stringify(frame.presentationRoot);
        canvas.dataset.loungerClips=JSON.stringify(frame.clips);
      }
      const IDLE_RELEASE_MS = 14_000;
      function controlledActor(): Actor {
        return actors.find((a) => a.person.id === controlledIdRef.current) ?? bossActor;
      }
      function takeControl(actor?: Actor) {
        const a = actor ?? controlledActor();
        const now = performance.now();
        control.lastInputAt = now;
        control.everControlled = true;
        if (control.active && control.actorId === a.person.id) return;
        if (control.active && control.actorId !== a.person.id) releaseControl();
        control.active = true;
        control.actorId = a.person.id;
        uiRef.current.setControlledAuto(false);
        a.walking = false;
        a.path = [];
        a.reactUntil = 0;
        a.graceUntil = 0;
        // Preserve the real starting position (including a seated anchor).
        // The new route must walk the exit instead of teleporting.
        control.startAnchor=[a.root.position.x,a.root.position.z];
        a.dest = null;
        a.action = "stand";
        a.forcedKey = "__controlled";
      }
      function releaseControl() {
        if(loungerRun?.state){queueLoungerExit(()=>releaseControl());return;}
        if (!control.active) return;
        clearManualDestination();
        control.persistent=false;control.startAnchor=null;
        control.active=false;
        control.moving=false;
        control.running=false;control.manualSpeed=0;
        uiRef.current.setControlledAuto(true);
        const a = actors.find((q) => q.person.id === control.actorId);
        if (a) {
          a.forcedKey = "__released";
          a.hold = Math.min(a.hold, 1.5);
        }
      }

      // Initial placement: restore exact spot/pose, not a new idle
      // timeout. Saved travel is replanned with the current roster and
      // collision model; task assignments still take precedence.
      {
        const desired = desiredStations();
        const saved = savedScene.people ?? {};
        const savedById=savedScene.peopleById??{};
        const selected=controlledActor();
        let selectedRestored=false;
        const placedSeats: MapStation[] = [];
        const availableSeat=(st:MapStation)=>!placedSeats.some(other=>stationsConflict(mapPlugin.id,other,st));
        const validAction = (v: string | undefined): StationAction =>
          v === "type" || v === "meet" || v === "rest" || v === "sip" ? v : "stand";
        // Restore the selected character first, so an NPC's stale location
        // cannot displace the owner from a valid saved spot.
        for (const a of [selected,...actors.filter(x=>x!==selected)]) {
          const person=peopleRef.current.find(q=>q.id===a.person.id)??a.person;
          const forced=desired.get(a.person.id);
          const spot=savedById[String(a.person.id)]??saved[a.person.name];
          let restored = false;
          if (
            spot &&
            Number.isFinite(spot.x) &&
            Number.isFinite(spot.z) &&
            Number.isFinite(spot.y??0) && (spot.y??0)>=0 && (spot.y??0)<=(mapPlugin.floors-1)*FH+(mapPlugin.walkSupport ? .241 : .001) &&
            spot.x > bnd.x0 &&
            spot.x < bnd.x1 &&
            spot.z > bnd.z0 &&
            spot.z < bnd.z1 &&
            ((!!mapPlugin.stair&&stairLane(mapPlugin.stair,spot.x)&&stairInterior(mapPlugin.stair,spot.z)&&
              Math.abs((spot.y??0)-stairHeight(mapPlugin.stair,FH,spot.z))<.24)||
              ((Math.abs((spot.y??0)-walkHeight(clamp(Math.round((spot.y??0)/FH),0,mapPlugin.floors-1),spot.x,spot.z))<.035||
                !!mapPlugin.walkSupport&&Math.abs(spot.y??0)<.035)&&
              free(clamp(Math.round((spot.y??0)/FH),0,mapPlugin.floors-1),spot.x,spot.z,BODY_R,[[spot.x,spot.z]])))
          ) {
            const seat = ALL_STATIONS.find((st) => st.id === spot.dest);
            const floor=clamp(Math.round((spot.y??0)/FH),0,mapPlugin.floors-1);
            // Saved seated positions refer to authored station IDs, not stale
            // XZ/pose data from an older furniture layout.
            const oldAction=validAction(spot.action??seat?.action);
            const restoredAction=supportedStationAction(mapPlugin.id,oldAction,seat);
            const invalidOldPose=oldAction!=="stand"&&restoredAction==="stand"&&!spot.walking;
            const savedSeated=!spot.walking&&restoredAction!=="stand";
            const savedGym=!!seat?.gymActivity&&!spot.walking&&Math.hypot(spot.x-seat.x,spot.z-seat.z)<.12&&Math.abs((spot.y??0)-stationY(seat))<.1;
            const seatClear=!!seat&&availableSeat(seat)&&free(seat.floor,seat.x,seat.z,BODY_R,[[seat.x,seat.z]]);
            if (seatClear&&seat&&(savedSeated||savedGym||invalidOldPose)) {
              enter(a, seat);
              a.action = restoredAction;
              a.heading = savedSeated||savedGym?seat.yaw:Number.isFinite(spot.yaw)?spot.yaw:seat.yaw;
              a.root.rotation.y = a.heading;
              restored = true;
            } else if (!savedSeated&&!invalidOldPose) {
              // Standing/walking spot: honour it even if it grazes a
              // collider (they were really there; the old free()
              // check silently reset people standing near furniture).
              enter(a, {
                id: `restored-${a.person.id}`,
                floor,
                x: spot.x,
                z: spot.z,
                yaw: Number.isFinite(spot.yaw) ? spot.yaw : 0,
                action: restoredAction,
                zone: seat?.zone ?? "lobby",
                seatLift: seat?.seatLift,
              });
              const physicalStair=mapPlugin.stair;
              if(physicalStair&&stairLane(physicalStair,spot.x)&&stairInterior(physicalStair,spot.z)){
                if(!spot.walking){a.root.position.x=physicalStair.centerX;a.root.position.z=stairTreadCenter(physicalStair,spot.z);}
                a.root.position.y=stairHeight(physicalStair,FH,a.root.position.z);
              }else a.root.position.y=walkHeight(floor,spot.x,spot.z);
              if (spot.walking && seat && (!reduced||forced?.id===seat.id) &&
                  (!forced||forced.id===seat.id)) {
                // Resume the journey they were on, even on the final
                // 0.6m approach. Stay standing until a valid route starts;
                // never snap into a seat or use its pose mid-route.
                const remaining=Math.hypot(seat.x-a.root.position.x,seat.z-a.root.position.z);
                if(seatClear&&remaining<=.06&&Math.abs(a.root.position.y-stationY(seat))<.04)enter(a,seat);
                else{
                  a.dest=seat;a.action="stand";
                  a.retryIn=forced?0:.15+actors.indexOf(a)*.08;
                }
              }
              restored = true;
            }
          }
          if (!restored) {
            const preferred = forced ?? (a.person.isBoss ? mapPlugin.spawn : homeStation(a.person));
            const st=availableSeat(preferred)?preferred:
              ALL_STATIONS.find(s=>s.action==="stand"&&!exclusiveStation(mapPlugin.id,s)&&free(s.floor,s.x,s.z,BODY_R))??mapPlugin.spawn;
            enter(a, st);
          }
          a.forcedKey = forced?.id ?? "idle";
          // A reload is not a reason to suspend any NPC: stagger the
          // first voluntary idle decisions; forced status changes act
          // immediately and restored journeys retry independently.
          a.graceUntil=0;
          a.graceStatus=person.status;
          if(!forced)a.hold=1+((actors.indexOf(a)*.73+rng()*.65)%5);
          else if(a.dest?.id!==forced.id)a.retryIn=0;
          if(a===selected)selectedRestored=restored;
          if(a.dest&&!a.walking&&(a.action!=="stand"||a.dest.gymActivity)&&exclusiveStation(mapPlugin.id,a.dest))placedSeats.push(a.dest);
        }
        // Resume the previous owner-controlled position without silently
        // handing that person back to patrol at the end of a restore grace
        // period. A saved explicitly auto-patrolling person stays auto.
        if(selectedRestored&&savedScene.controlledId===selected.person.id&&savedScene.controlledManual!==false&&
            propsRef.current.canControlBoss!==false){
          control.active=true;control.actorId=selected.person.id;control.everControlled=true;control.persistent=true;
          control.lastInputAt=performance.now();control.startAnchor=[selected.root.position.x,selected.root.position.z];
          control.pose=!!selected.dest&&(selected.action!=="stand"||!!selected.dest.gymActivity);
          control.destination=control.pose?selected.dest:null;
          selected.walking=false;selected.path=[];selected.graceUntil=0;selected.forcedKey="__controlled";
          if(!control.pose){selected.dest=null;selected.action="stand";}
          uiRef.current.setControlledAuto(false);
        }
      }

      function escapeStuck(a: Actor) {
        const pos = a.root.position;
        a.stuckT = 0;
        a.anchorX = pos.x;
        a.anchorZ = pos.z;
        if (!a.dest) return;
        const floor = pos.y > FH * 0.55 ? 1 : 0;
        const ignore=npcMotionIgnore(a);
        a.patrol.stuckReplans++;
        if(++a.stuckRecoveries>=4){
          // Repeated replans without physical progress must not keep a
          // permanent walking animation alive. Preserve any forced task.
          a.patrol.stuckRetired++;a.patrol.lastFailure="stuckRetired";a.walking=false;a.path=[];a.action="stand";
          if(!desiredStations().get(a.person.id))a.dest=null;
          a.hold=1.2;a.retryIn=.9;a.stuckRecoveries=0;return;
        }
        for (const r of [0.55, 0.8, 1.05]) {
          for (let k = 0; k < 10; k++) {
            const ang = (k / 10) * PI * 2 + a.person.id;
            const x = pos.x + Math.cos(ang) * r;
            const z = pos.z + Math.sin(ang) * r;
            const y=mapPlugin.walkSupport?walkHeight(floor,x,z):pos.y;
            if (reservedLoungerBlocks(a,x,y,z)||!free(floor, x, z, 0.26, ignore)) continue;
            if (!clearLine(floor, pos.x, pos.z, x, z, ignore, 0.24)) continue;
            const rest=routeWithSeatAccess({x,y,z},a.dest,null,npcDepartureIgnore(a));
            if (!rest.length) continue;
            a.path = [[x, y, z], ...rest];
            a.walking = true;
            return;
          }
        }
        a.yieldUntil = performance.now() + 900;
        const fresh=routeWithSeatAccess({x:pos.x,y:pos.y,z:pos.z},a.dest,null,npcDepartureIgnore(a));
        if(fresh.length)a.path=fresh;
        else{a.patrol.stuckNoRoute++;a.patrol.lastFailure="stuckNoRoute";}
      }

      let globalT = 0;
      // Dialogue partner the boss is talking to (faces her, Talk clip).
      let dialogueMemberId: number | null = null;

      // Motion/decision ticks operate on authoritative world coordinates.
      // Skeleton evaluation, badge drawing and visual offsets run once per
      // rendered frame below, regardless of the number of simulation steps.
      function stepActorMotion(a: Actor, dt: number, desiredMap: ReadonlyMap<number, MapStation | null>, nowMs: number) {
        if(loungerRun?.state&&loungerRun.actor===a){a.idleClockMs=nowMs;return;}
        const idleElapsed=a.idleClockMs>0?Math.min(.5,Math.max(0,(nowMs-a.idleClockMs)/1000)):dt;
        a.idleClockMs=nowMs;
        const person = peopleRef.current.find((p) => p.id === a.person.id) ?? a.person;
        const isControlled = control.active && control.actorId === a.person.id;
        const inDialogue = dialogueMemberId === a.person.id;
        // Grace ends early if their status changes (a new task
        // discussion must still gather everyone at once).
        if (a.graceUntil && person.status !== a.graceStatus) a.graceUntil = 0;
        const inGrace = nowMs < a.graceUntil;
        const desired =
          isControlled || inDialogue || inGrace
            ? null
            : (desiredMap.get(a.person.id) ?? null);
        let mustVacate=false;
        if (!desired && a.dest && exclusiveStation(mapPlugin.id,a.dest) && !isControlled && !inDialogue && !inGrace) {
          const wanted = actors.some(
            (other) => other !== a && desiredMap.get(other.person.id)?.id === a.dest?.id,
          );
          if (wanted) {
            mustVacate=true;
            if (a.walking) {
              const now = nowMs;
              if (now >= a.vacateAt) {
                a.vacateAt = now + 600;
                nextWander(a);
              }
            } else a.hold = Math.min(a.hold, 0.2);
          }
        }
        const key = isControlled
          ? "__controlled"
          : inDialogue
            ? "__dialogue"
            : inGrace
              ? "__restored"
              : (desired?.id ?? "idle");
        if (key !== a.forcedKey) {
          a.forcedKey = key;
          if (desired) {
            a.reactUntil = 0;
            if (!travel(a, desired)) {
              a.retryIn=1.2;
              // A newly assigned task outranks an old voluntary journey.
              // If its route is blocked, wait/retry from this physical
              // position rather than finishing the obsolete patrol.
              if(a.walking&&a.dest?.id!==desired.id){a.walking=false;a.path=[];a.action="stand";}
            }
          } else if (!isControlled && !inDialogue && !inGrace) {
            a.hold = Math.min(a.hold, 1.2);
          }
        }
        if (desired && !a.walking && a.dest?.id !== desired.id) {
          a.retryIn -= dt;
          if (a.retryIn <= 0) {
            a.retryIn = 1.2;
            travel(a, desired);
          }
        }
        if (
          !a.walking &&
          a.dest && !a.dest.id.startsWith("restored-") &&
          (!desired||a.dest.id===desired.id) &&
          nowMs >= a.reactUntil &&
          !isControlled &&
          !inDialogue
        ) {
          const away = Math.hypot(
            a.root.position.x - a.dest.x,
            a.root.position.z - a.dest.z,
          );
          const floorAway = Math.abs(a.root.position.y - stationY(a.dest));
          if (away > 0.06 || floorAway > 0.1) {
            a.retryIn -= dt;
            if (a.retryIn <= 0) {
              a.retryIn = 0.9;
              a.arrivalRetries++;
              if (!travel(a, a.dest) && !desired && (!reduced||mustVacate) && a.arrivalRetries > 6) {
                a.arrivalRetries = 0;
                nextWander(a);
              }
            }
          }
        }
        const reacting = nowMs < a.reactUntil;
        const pos = a.root.position;
        if (inDialogue) {
          a.heading = swingTo(
            a.heading,
            Math.atan2(
              controlledActor().root.position.x - pos.x,
              controlledActor().root.position.z - pos.z,
            ),
            Math.min(1, dt * 6),
          );
          a.chatUntil = nowMs + 400;
        } else if (reacting && !(cameraMode==="boss"&&a.person.id===controlledIdRef.current)) {
          // A reaction must not make the rear-follow subject chase its own
          // camera. Other characters retain their existing face-to-greet.
          const face =
            cameraMode !== "god" && a.person.id !== controlledIdRef.current
              ? controlledActor().root.position
              : cam.position;
          a.heading = swingTo(
            a.heading,
            Math.atan2(face.x - pos.x, face.z - pos.z),
            Math.min(1, dt * 6),
          );
        } else if (!a.walking&&a.dest&&(!isControlled||control.pose)) {
          a.heading = swingTo(a.heading, a.dest.yaw, Math.min(1, dt * 4));
        }
        if (a.walking && !reacting && !inDialogue) {
          // Only the static-stuck watchdog may impose a short retry wait.
          // Other actors are non-blocking, including on authored stairs.
          if (nowMs>=a.yieldUntil) {
            let rem = dt * a.speed;
            while (rem > 0 && a.path.length) {
              const target = a.path[0];
              if (!target) break;
              const dx = target[0] - pos.x;
              const dy = target[1] - pos.y;
              const dz = target[2] - pos.z;
              const dd = Math.hypot(dx, dz);
              if(dd<.002){
                if(Math.abs(pos.y-target[1])>.25){a.stuckT+=dt;if(a.stuckT>.9)escapeStuck(a);break;}
                a.path.shift();continue;
              }
              const take = Math.min(dd, rem);
              const nx = pos.x + (dx / dd) * take;
              const nz = pos.z + (dz / dd) * take;
              const expectedY=pos.y+dy*(take/dd);
              const tryStep=(x:number,z:number)=>{
                if(Math.hypot(x-pos.x,z-pos.z)<1e-6)return false;
                const y=groundFor(x,z,pos,npcMotionIgnore(a,x,z));
                if(y===null||Math.abs(y-expectedY)>.29||reservedLoungerBlocks(a,x,y,z)||doorBlocks(a,x,z))return false;
                recordDoorPass(a,x,z);pos.set(x,y,z);return true;
              };
              // Always validate the actual floor or authored tread at
              // the proposed X/Z, including short corner avoidance steps.
              const startZ=pos.z;
              const moved=tryStep(nx,nz)||(!doorWaiting.has(a.person.id)&&(tryStep(nx,pos.z)||tryStep(pos.x,nz)));
              if (!moved) {
                if(doorWaiting.has(a.person.id)){a.stuckT=0;break;}
                // Blocked: don't clip through — stuck watchdog will
                // step aside and replan.
                a.stuckT += dt;
                if (a.stuckT > 0.9) escapeStuck(a);
                break;
              }
              a.phase += take * 7.4;
              a.heading = stairTravelHeading(mapPlugin.stair,FH,pos,pos.z-startZ) ??
                swingTo(a.heading, Math.atan2(dx, dz), Math.min(1, dt * 7));
              rem -= take;
              if(take===dd&&Math.hypot(pos.x-target[0],pos.z-target[2])<.03&&Math.abs(pos.y-target[1])<.25)a.path.shift();
            }
            if(doorWaiting.has(a.person.id)){a.anchorX=pos.x;a.anchorZ=pos.z;a.stuckT=0;}
            else if (Math.hypot(pos.x - a.anchorX, pos.z - a.anchorZ) > 0.3) {
              a.anchorX = pos.x;
              a.anchorZ = pos.z;
              a.stuckT = 0;a.stuckRecoveries=0;
            } else {
              a.stuckT += dt;
              if (a.stuckT > 2.4 && a.path.length) escapeStuck(a);
            }
          }
          if (a.walking&&!a.path.length && a.dest) {
            const dest = a.dest;
            const away = Math.hypot(pos.x - dest.x, pos.z - dest.z);
            const occupant=stationBlocked(a,dest);
            if (away <= 0.06 && Math.abs(pos.y-stationY(dest))<.04 && !occupant) {
              enter(a, dest);
            } else if (
              away>.06&&Math.abs(pos.y-stationY(dest))<.04&&
              !occupant&&
              clearLine(dest.floor, pos.x, pos.z, dest.x, dest.z, [
                [pos.x, pos.z],
                [dest.x, dest.z],
              ])
            ) {
              // Walk the last stretch instead of snapping (teleporting
              // up to 0.6m read as clipping through the furniture).
              a.path = [[dest.x, stationY(dest), dest.z]];
              a.walking = true;
            } else {
              a.walking = false;
              a.hold = 30;
              a.retryIn = Math.min(a.retryIn, 0.5);
            }
          }
        } else if (!desired && (!reduced||mustVacate) && !reacting && !isControlled && !inDialogue) {
          // Dwell is wall-clock activity, not distance/physics. One
          // bounded timer per frame prevents low WebGL FPS from stretching
          // a 4s pause into tens of seconds or catching up after background.
          a.hold-=idleElapsed;
          if (a.hold <= 0 && !inGrace) nextWander(a);
        }
        // Release the departure exemption in the tick that exits its
        // seat radius or floor, not on a later collision query.
        if(a.departureAnchor)npcDepartureIgnore(a);
        // Constrain immediately within every motion tick, not only on the next render.
        const st=mapPlugin.stair;
        if(st&&stairLane(st,pos.x)&&stairInterior(st,pos.z)&&Math.abs(pos.y-stairHeight(st,FH,pos.z))<.25)a.heading=stairBodyHeading(a.heading);
        const seated=!a.walking&&(!isControlled||control.pose&&!control.moving)&&(a.action==="type"||a.action==="meet"||a.action==="rest");
        if(seated&&a.dest?.seatApproach)a.heading=a.dest.yaw;
        a.root.rotation.y=a.heading;
      }

      let poseUpdates=0,mixerUpdates=0,poseFrames=0,maxPoseUpdatesPerFrame=0,maxMixerUpdatesPerFrame=0;
      const previousMotion=new Map<number,MotionPose>();
      const motionPose=(a:Actor):MotionPose=>({x:a.root.position.x,y:a.root.position.y,z:a.root.position.z,heading:a.heading});
      function updateActorPose(a: Actor, dt: number, nowMs: number, alpha=1) {
        const person=peopleRef.current.find(p=>p.id===a.person.id)??a.person;
        if(person.status!==a.badgeStatus){a.badgeStatus=person.status;a.drawBadgeCard(person.status);}
        if(loungerRun?.state&&loungerRun.actor===a){renderLounger(loungerRun);return;}
        const isControlled=control.active&&control.actorId===a.person.id;
        const inDialogue=dialogueMemberId===a.person.id;
        const reacting=nowMs<a.reactUntil;
        const reactT=reacting?(nowMs-a.reactStart)/1000:0;
        const reactEnv=reacting?clamp((a.reactUntil-nowMs)/500,0,1):0;
        const pos=a.root.position;
        if(perf.enabled)poseUpdates++;
        const walking = a.walking;
        const doorGesturing=doorGestureActors.has(a.person.id);
        const walkingNow = !doorGesturing&&!doorWaiting.has(a.person.id)&&(
          (walking && !reacting && nowMs >= a.yieldUntil) ||
          (isControlled && (control.moving||control.locomotion.grace>0)));
        const manualPose=isControlled&&control.pose&&!control.moving;
        const gymExercise=!walkingNow&&!reacting&&!inDialogue&&person.status!=="offline"&&(!isControlled||manualPose)&&a.dest?.gymActivity&&
          Math.hypot(pos.x-a.dest.x,pos.z-a.dest.z)<.1?a.dest.gymActivity:null;
        const ownsCoffee=!!coffeeExpiry(a.coffeeUntil,Date.now());
        const coffeeSeat=!walking&&(!isControlled||manualPose)&&a.action==="sip";
        const sit =
          !walking &&
          (!isControlled||manualPose) &&
          (a.action === "type" || a.action === "meet" || a.action === "rest" || coffeeSeat&&isControlled&&(!ownsCoffee||nowMs>=a.sipUntil));
        const typing =
          !walking &&
          (!isControlled||manualPose) &&
          a.action === "type" &&
          (manualPose||person.status === "busy" ||
            person.status === "idle" ||
            (person.isBoss && flagsRef.current.bossDeveloping));
        const meetingGesture = !walking && person.status === "meeting" &&
          (a.action==="meet"||(mapPlugin.id==="qingyu-island"&&a.action==="stand"&&a.dest?.id.startsWith("meet-")));
        const sip=coffeeSeat&&(!isControlled||ownsCoffee&&nowMs<a.sipUntil);
        const standingSip=isControlled&&ownsCoffee&&a.action==="stand"&&!walkingNow&&nowMs<a.sipUntil&&!reacting;
        const offline = person.status === "offline";
        const u = Math.sin(a.phase);
        const breath = reduced ? 0 : Math.sin(globalT * 2.3 + a.person.id);
        const hop =
          reacting && !sit && !offline && !reduced
            ? Math.abs(Math.sin(reactT * 9)) * 0.075 * reactEnv
            : 0;
        // The actual stair tread is narrower in its rise direction
        // than a sideways chibi stance. Face up/down the stairs, while
        // the camera remains independently rotatable in its safe rig.
        const bodyStair=mapPlugin.stair;
        const onPhysicalTread=!!bodyStair&&stairLane(bodyStair,pos.x)&&stairInterior(bodyStair,pos.z)&&Math.abs(pos.y-stairHeight(bodyStair,FH,pos.z))<.25;
        if(onPhysicalTread)a.heading=stairBodyHeading(a.heading);
        if(sit&&a.dest?.seatApproach)a.heading=a.dest.yaw;
        a.root.rotation.y = a.heading;
        // Use a visual-only pose; authoritative root, navigation, collisions
        // and persisted coordinates never see sub-tick positions.
        const current=motionPose(a),previous=previousMotion.get(a.person.id);
        const movingVisual=walkingNow&&!sit&&!sip&&!control.seatTransition;
        const support=(x:number,z:number,from:MotionPose)=>groundFor(x,z,from,[[from.x,from.z],[current.x,current.z]]);
        const stairVisual=bodyStair?interpolateStairMotion(bodyStair,FH,previous,current,alpha,movingVisual,support,a.visualPose):null;
        let visual=stairVisual??interpolateMotion(previous,current,alpha,movingVisual);
        const raised=mapPlugin.walkSupport;
        if(raised&&previous&&movingVisual){
          const local=support(visual.x,visual.z,previous);
          if(local===null)visual=current;
          else visual={...visual,y:Math.max(local,visual.y,raisedWalkingHeight(raised,visual.x,visual.z,current.x-previous.x,current.z-previous.z))};
          a.stairVisualLift=Math.max(0,visual.y-walkHeight(0,visual.x,visual.z));
          // Keep this short visual lift for the original end-of-step decay.
        }else{
          if(visual!==current&&previous&&!stairVisual&&support(visual.x,visual.z,previous)!==current.y)visual=current;
          if(stairVisual&&visual===stairVisual&&previous){
            a.stairVisualLift=Math.max(0,visual.y-(support(visual.x,visual.z,previous)??visual.y));
          }else if(!movingVisual&&(a.stairVisualLift??0)>0&&!sit&&!sip){
            a.stairVisualLift=(a.stairVisualLift??0)*Math.exp(-18*dt);
            if(a.stairVisualLift<.001)a.stairVisualLift=0;
            visual={...visual,y:visual.y+a.stairVisualLift};
          }else a.stairVisualLift=0;
        }
        a.visualPose=visual;
        a.rig.position.y = (walkingNow ? 0.026 * Math.abs(u) : 0.006 * breath) + hop;
        a.hips.position.y = sit ? 0.58 : 0.505;
        a.body.rotation.set(
          sit ? (a.action === "rest" ? -0.135 : 0.055) : 0.025,
          0,
          (walkingNow ? u * 0.026 : 0) +
            (reacting && !offline && !reduced ? Math.sin(reactT * 5.5) * 0.055 * reactEnv : 0),
        );
        a.neck.rotation.set(
          offline
            ? 0.48 + (reacting && !reduced ? Math.sin(reactT * 2.4) * 0.07 : 0)
            : reacting && !reduced
              ? Math.sin(reactT * 7) * 0.09 * reactEnv
              : walkingNow
                ? u * 0.021
                : sip
                  ? -0.056
                  : breath * 0.026,
          reacting || inDialogue
            ? 0
            : reduced
              ? 0
              : Math.sin(globalT * 1.07 + a.person.id) * 0.085,
          reacting && !offline && !reduced ? Math.sin(reactT * 5.5) * 0.12 * reactEnv : 0,
        );
        const fallbackCarry=ownsCoffee&&!typing&&!reacting&&(walkingNow||!sit||coffeeSeat);
        a.cup.visible = !a.model&&(sip||standingSip||fallbackCarry);
        if (reacting) {
          const pulse = reduced ? 1.15 : 1 + 0.38 * (0.5 + 0.5 * Math.sin(reactT * 7));
          a.ring.scale.set(pulse, pulse, 1);
          a.ringMat.opacity = 0.8 * reactEnv;
        } else if (a.ringMat.opacity > 0) {
          a.ringMat.opacity = Math.max(0, a.ringMat.opacity - dt * 2.4);
        }
        // Idle V4 moments: stretch / look around / crouch now and
        // then while standing idle (never seated, never controlled).
        if (
          !walking &&
          !isControlled &&
          !inDialogue &&
          !reacting &&
          !offline &&
          a.action === "stand" && !gymExercise &&
          person.status === "idle" &&
          nowMs >= a.nextIdleAt &&
          nowMs >= a.actionUntil
        ) {
          const idleClips: [string, number][] = [
            ["Stretch", 3000],
            ["LookAround", 3400],
            ["Crouch", 2500],
          ];
          const pick = idleClips[Math.floor(rng() * idleClips.length)] ?? idleClips[0];
          if (pick) {
            a.actionClip = pick[0];
            a.actionUntil = nowMs + pick[1];
          }
          a.nextIdleAt = nowMs + 38_000 + rng() * 35_000;
        }
        if (a.model && a.mixer) {
          // Restore the unadjusted mixer pose before advancing any clip.
          // Some V4 clips do not animate Tail1; never accumulate offsets.
          const tail=a.model.getObjectByName("Tail1");
          if(tail&&a.tailUnadjusted)tail.quaternion.copy(a.tailUnadjusted);
          let clip = "Idle";
          let timeScale = 1;
          let lift = 0;
          let seatFwd = 0;
          let mode: "loop" | "once" | "hold" = "loop";
          const exerciseClip=gymExercise?SCENE_ACTIVITY_CLIP[gymExercise]:null;
          if(doorGesturing&&a.clips?.has("DoorOpen")){clip="DoorOpen";mode="once";}
          else if(exerciseClip&&a.clips?.has(exerciseClip)){
            clip=exerciseClip;mode="loop";timeScale=gymExercise==="run"?1.42:1;
          }else if (nowMs < a.actionUntil && a.actionClip && !sit && !typing && !sip && !walkingNow) {
            clip = a.actionClip;
            mode = "once";
          } else if (reacting && !sit && !typing && !sip && !offline && !walkingNow) {
            clip = a.reactClip;
            mode = a.reactClip === "Dance" ? "loop" : "once";
          } else if (standingSip&&a.clips?.has("CoffeeStanding")) {
            clip="CoffeeStanding";mode="once";
          } else if (isControlled&&control.persistent&&!walkingNow&&!manualPose&&!inDialogue) {
            // A completed owner-directed walk remains Idle instead of
            // letting background meeting/greeting/chat flags steal its pose.
            // Explicit gestures and click reactions were handled above.
            clip = "Idle";
          } else if (
            (inDialogue || nowMs < a.chatUntil) &&
            !sit &&
            !typing &&
            !sip &&
            !offline &&
            !walkingNow
          ) {
            clip = "Talk";
          } else if (walkingNow) {
            if (isControlled && control.running) {
              clip = "Run";
              timeScale = Math.max(.3,2.1*control.locomotion.speed/3.3);
            } else {
              clip = "Walk";
              timeScale = isControlled ? Math.max(.25,1.45*control.locomotion.speed/2.05) : 1.25;
            }
          } else if (typing) {
            clip = "Typing";
            lift = a.dest?.seatLift ?? 0.29;
            seatFwd = 0.15;
          } else if (sip) {
            clip = "Coffee";
            lift = a.dest?.seatLift ?? 0.38;
            seatFwd = a.dest?.seatLift !== undefined ? 0.12 : 0;
          } else if (sit) {
            // Sofa/hammock/beach rest uses the V4 lounge pose;
            // meeting chairs keep SitDown.
            const lounge = a.action === "rest" && (a.dest?.restPose==="recline"||(mapPlugin.id!=="qingyu-island"&&a.dest?.restPose!== "sit" && (a.dest?.id.startsWith("sofa-") ?? false)));
            clip = lounge ? "LoungeIdle" : "SitDown";
            lift = a.dest?.seatLift ?? (coffeeSeat?0.38:0.29);
            // Chibi shins are short: seated at the chair centre they
            // hang through the seat pan. Sit toward the front edge
            // so knees clear it and shins drop in front of the chair.
            seatFwd = a.dest?.seatForward??(lounge ? 0.08 : 0.15);
            const seated = ["Typing", "Coffee", "SitDown", "LoungeIdle"].includes(
              (a.clipName??"").replace(/CoffeeCarry$/,""),
            );
            mode = lounge ? "loop" : seated ? "hold" : "once";
          } else if (
            meetingGesture ||
            (a.action === "stand" && flagsRef.current.discussing && a.person.isBoss) ||
            (a.greetUntil !== undefined && performance.now() < a.greetUntil)
          ) {
            clip = "Wave";
          } else if (offline) {
            timeScale = 0.35;
          }
          if(compiledAnnex?.hasGym&&!sit)lift=Math.max(lift,gymSurfaceHeight(compiledAnnex.furniture,visual.x,visual.z));
          const carrying=!gymExercise&&!doorGesturing&&ownsCoffee&&a.clips?.has(clip+"CoffeeCarry");
          if(carrying)clip+="CoffeeCarry";
          setClip(a, clip, timeScale, mode);
          const k = dt === 0 ? 1 : Math.min(1, dt * 6);
          a.modelLift += (lift - a.modelLift) * k;
          a.seatFwd += (seatFwd - a.seatFwd) * k;
          const bounce =
            reacting && sit && !offline && !reduced
              ? Math.abs(Math.sin(reactT * 9)) * 0.045 * reactEnv
              : hop;
          a.model.position.set(
            visual.x + Math.sin(visual.heading) * a.seatFwd,
            visual.y + a.modelLift + bounce,
            visual.z + Math.cos(visual.heading) * a.seatFwd,
          );
          a.model.rotation.y = visual.heading;
          a.mixer.update(reduced ? dt * 0.4 : dt);
          if(a.gymProps){for(const weight of a.gymProps.weights)weight.visible=!!gymExercise&&clip==="GymLift";
            if(a.gymProps.bottle)a.gymProps.bottle.visible=!!gymExercise&&clip==="GymDrink";}
          if(a.coffeeMug){
            // Original GLB animates scale almost to zero outside Coffee;
            // incompatible gestures stay hidden even during cross-fade.
            a.coffeeMug.visible=clip==="Coffee"&&(!isControlled||ownsCoffee)||ownsCoffee&&(clip==="CoffeeStanding"||!!carrying);
          }
          if(perf.enabled)mixerUpdates++;
          if(tail){
            const targetLift=onPhysicalTread?(bodyStair?.tailLift??0):sit?(a.dest?.tailLift??0):0;
            const previous=a.tailLiftCurrent??0;
            // Immediately apply the measured clearance when entering a
            // constrained surface; blend back only on leaving.
            const extra=targetLift>previous?targetLift:Math.max(targetLift,previous-dt*5);
            a.tailLiftCurrent=extra;
            if(extra>1e-4){
              if(!a.tailUnadjusted)a.tailUnadjusted=new THREE.Quaternion();
              a.tailUnadjusted.copy(tail.quaternion);
              tail.quaternion.multiply(tailOffset.setFromAxisAngle(tailAxis,extra));
            }else a.tailUnadjusted=undefined;
          }
        }
        const waveArm = sip ? 0 : 1;
        for (let j = 0; j < 2; j++) {
          const s = j === 0 ? -1 : 1;
          const ph = s * u;
          const leg = a.legs[j];
          const arm = a.arms[j];
          if (!leg || !arm) continue;
          leg[0].rotation.x = walkingNow ? ph * 0.67 : sit ? -1.17 : 0;
          leg[1].rotation.x = walkingNow ? 0.09 + 0.47 * Math.max(0, -ph) : sit ? 1.3 : 0.06;
          if (reacting && !offline) {
            if (j === waveArm) {
              arm[0].rotation.z =
                s * (2.62 + (reduced ? 0 : Math.sin(reactT * 11) * 0.38 * reactEnv));
              arm[0].rotation.x = -0.12;
              arm[1].rotation.x = -0.28 + (reduced ? 0 : Math.sin(reactT * 11 + 0.7) * 0.22 * reactEnv);
            } else if (sip && j === 1) {
              arm[0].rotation.z = s * 0.07;
              arm[0].rotation.x = -1.0 - 0.25 * Math.sin(globalT * 2);
              arm[1].rotation.x = -1.12;
            } else {
              arm[0].rotation.z =
                s * (0.85 + (reduced ? 0 : Math.sin(reactT * 9 + PI) * 0.18 * reactEnv));
              arm[0].rotation.x = -0.3;
              arm[1].rotation.x = -0.45;
            }
            continue;
          }
          arm[0].rotation.z = s * (walkingNow ? 0.11 : 0.07);
          if(fallbackCarry&&!sip&&!standingSip&&j===1){arm[0].rotation.x=-.32;arm[1].rotation.x=-1.0;continue;}
          arm[0].rotation.x = walkingNow
            ? -ph * 0.59
            : typing
              ? -0.69 + 0.08 * Math.sin(globalT * 10 + a.person.id + j * PI)
              : (sip||standingSip) && j === 1
                ? -1.0 - 0.25 * Math.sin(globalT * 2)
                : meetingGesture && j === 0
                  ? -0.72 + 0.31 * breath
                  : a.action === "rest" && sit
                    ? -0.46
                    : -0.18;
          arm[1].rotation.x = walkingNow
            ? -0.2
            : typing
              ? -0.64
              : (sip||standingSip) && j === 1
                ? -1.12
                : meetingGesture && j === 0
                  ? -0.55
                  : -0.22;
        }
      }

      // ---------------------------------------------------------- camera + input
      // One world-space pose. Actor simulation cannot change its chosen
      // orientation or zoom; optional lock translates the presentation rig.
      const held=new Set<string>();
      let thirdMoveYaw:number|null=null;
      const cameraBounds={...bnd,y0:0,y1:mapPlugin.floors*FH};
      const firstActor=controlledActor(),firstPoint=firstActor.root.position.clone();
      const firstTarget:CameraPoint=[firstPoint.x,firstPoint.y+THIRD_PERSON.lookHeight,firstPoint.z];
      const firstYaw=firstActor.heading;
      let followPreference=propsRef.current.cameraLocked;
      const followsMode=(mode:ViewMode)=>cameraFollowActive(followPreference,mode,propsRef.current.canControlBoss!==false);
      const following=()=>followsMode(cameraMode);
      const subjectTarget=():CameraPoint=>{
        const a=controlledActor(),p=a.visualPose??motionPose(a);
        // Follow the same interpolated presentation root as the rendered
        // model, not the animated head or changing actor heading.
        return [p.x,p.y+THIRD_PERSON.lookHeight,p.z];
      };
      function cameraPreset(target:CameraPoint,yaw:number,elevation:number,distance:number,mode:ViewMode=cameraMode):ManualCameraPose {
        return {target,yaw,elevation:cameraElevation(elevation,mode),distance,
          zoomDistance:zoomLimit(distance,cameraZoomLimits(mode,cameraBounds),THIRD_PERSON.distance)};
      }
      function godBounds(focus=displayedFloorFocus) {
        return godFloorBounds(cameraBounds,focus,mapPlugin.floors,FH);
      }
      function overviewPose(focus=displayedFloorFocus):ManualCameraPose {
        const bounds=godBounds(focus),target:CameraPoint=[(bounds.x0+bounds.x1)/2,(bounds.y0+bounds.y1)/2,(bounds.z0+bounds.z1)/2];
        const yaw=mapPlugin.godView.yaw,elevation=godElevation(mapPlugin.floors>1&&focus!=="all"?.72:mapPlugin.godView.elevation);
        const aspect=Math.max(1,wrap?.clientWidth??1)/Math.max(1,wrap?.clientHeight??1);
        const distance=zoomLimit(godFitDistance(bounds,target,yaw,elevation,viewFov(aspect,"god",1),aspect),CAMERA_ZOOM.god,21);
        return cameraPreset(target,yaw+PI,elevation,distance,"god");
      }
      const restoredCamera=restoreManualCamera(savedScene.manualCamera,cameraMode,cameraBounds);
      let manualPose:ManualCameraPose=restoredCamera??(cameraMode==="god"?overviewPose():
        cameraPreset(firstTarget,savedScene.viewMode==="boss"&&Number.isFinite(savedScene.cam?.yaw)?savedScene.cam!.yaw:firstYaw,
          cameraMode==="fps"?.08:THIRD_PERSON.pitch,
          zoomLimit(savedScene.cam?.zoomDistance,cameraZoomLimits(cameraMode,cameraBounds),THIRD_PERSON.distance)));
      // Old God saves already recorded a world target; migrate once.
      if(!restoredCamera&&cameraMode==="god"&&savedGod&&Number.isFinite(savedGod.x)&&Number.isFinite(savedGod.y)&&
        Number.isFinite(savedGod.z)&&Number.isFinite(savedGod.yaw)&&Number.isFinite(savedGod.el)&&Number.isFinite(savedGod.dist)&&savedGod.dist>0){
        manualPose=cameraPreset([clamp(savedGod.x,bnd.x0,bnd.x1),clamp(savedGod.y,0,mapPlugin.floors*FH),clamp(savedGod.z,bnd.z0,bnd.z1)],
          savedGod.yaw+PI,godElevation(savedGod.el),zoomLimit(savedGod.dist,CAMERA_ZOOM.god,21));
      }
      let cameraDirty=true,cameraInitialized=false,cameraRevision=0,cameraChecks=0,cameraRejected=0,cameraWrites=0,cameraCpuMs=0;
      let followChecks=0,followSweeps=0,followFrames=0,followIdle=0,followBlocked=0,followCpuMs=0;
      let followCache:{target:CameraPoint;yaw:number;elevation:number;desired:number;safe:number}|null=null;
      let lastPersonalPose=cameraMode==="god"?null:manualPose;
      let lastPersonalMode:ViewMode|null=cameraMode==="god"?null:cameraMode;
      type ViewTransition={kind:"blend"|"fade";from:ManualCameraPose;to:ManualCameraPose;mode:ViewMode;reason:string;
        elapsed:number;duration:number;phase:"out"|"in";failed?:boolean;floorFocus?:FloorFocus;};
      let transition:ViewTransition|null=null;
      let transitionMask:HTMLDivElement|undefined;
      let transitionStarted=0,transitionCompleted=0,transitionCancelled=0,transitionFailed=0,transitionFallbacks=0,transitionCpuMs=0,transitionSamples=0;
      function maskView(opacity:number){
        if(opacity>0&&!transitionMask){
          transitionMask=document.createElement("div");
          transitionMask.dataset.cameraTransitionMask="true";
          transitionMask.setAttribute("aria-hidden","true");
          transitionMask.style.cssText="position:absolute;inset:0;z-index:7;pointer-events:none;background:var(--surface,#1f2937);";
          wrap!.append(transitionMask);
        }
        if(transitionMask){transitionMask.style.opacity=String(opacity);transitionMask.style.visibility=opacity>0?"visible":"hidden";}
      }
      function cancelCameraTransition(syncMode=true){
        if(!transition)return;
        transition=null;transitionCancelled++;maskView(0);followCache=null;
        // Interrupted before a covered cut: the old mode is still displayed.
        if(syncMode){viewModeRef.current=cameraMode;setViewMode(cameraMode);uiRef.current.setFloorFocus(displayedFloorFocus);}
        publishManualCamera();
      }
      let followObstructed=false;
      const noteFollowBlocked=(blocked:boolean)=>{
        if(followObstructed===blocked)return;
        followObstructed=blocked;canvas.dataset.cameraFollowObstructed=String(blocked);

      };
      function cameraChanged(reason:string){
        cameraDirty=true;cameraRevision++;
        canvas.dataset.manualCameraReason=reason;
        persistedCamera=savedManualCamera(manualPose);
      }
      function publishManualCamera(){
        canvas.dataset.manualCameraPose=JSON.stringify({...savedManualCamera(manualPose),mode:cameraMode,
          revision:cameraRevision,position:cam.position.toArray(),fov:cam.fov});
        canvas.dataset.manualCameraMetrics=JSON.stringify({checks:cameraChecks,rejected:cameraRejected,writes:cameraWrites,cpuMs:cameraCpuMs,
          exactCameraQueries,cameraMeshTests,cameraMaxCandidates,followChecks,followSweeps,followFrames,followIdle,followBlocked,followCpuMs});
        canvas.dataset.cameraTransition=JSON.stringify({kind:transition?.kind??"none",phase:transition?.phase??null,reason:transition?.reason??null,
          mode:transition?.mode??cameraMode,elapsed:transition?.elapsed??0,opacity:Number(transitionMask?.style.opacity??0),
          started:transitionStarted,completed:transitionCompleted,cancelled:transitionCancelled,failed:transitionFailed,fallbacks:transitionFallbacks,cpuMs:transitionCpuMs,samples:transitionSamples});
        canvas.dataset.cameraLocked=String(following());
        canvas.dataset.cameraLockPreferred=String(followPreference);
        canvas.dataset.cameraFollowObstructed=String(followObstructed);
        // Existing diagnostics now describe the independent manual rig.
        canvas.dataset.cameraYaw=manualPose.yaw.toFixed(4);
        canvas.dataset.thirdPersonDistance=manualPose.distance.toFixed(4);
        canvas.dataset.thirdPersonDesiredDistance=String(manualPose.zoomDistance);
        canvas.dataset.thirdPersonRequestedDistance=String(manualPose.zoomDistance);
        canvas.dataset.cameraZoomLimits=JSON.stringify(cameraZoomLimits(cameraMode,cameraBounds));
        canvas.dataset.thirdPersonZoomDistance=manualPose.distance.toFixed(4);
        canvas.dataset.thirdPersonPitch=String(manualPose.elevation);
        canvas.dataset.thirdPersonHeadingLocked="false";
        canvas.dataset.thirdPersonAvatarOpacity="1";
        canvas.dataset.godElevation=manualPose.elevation.toFixed(4);
        canvas.dataset.godDistance=manualPose.distance.toFixed(4);
        canvas.dataset.godZoomTarget=String(manualPose.zoomDistance);
        canvas.dataset.godFocus=displayedFloorFocus;
        canvas.dataset.godRequestedFocus=floorFocusRef.current;
      }
      // God cutaway deliberately views the building from outside; the
      // interior modes only query static occlusion for user camera input.
      function safeCameraDistance(pose:ManualCameraPose,mode:ViewMode=cameraMode){
        // Fixed-view rule: never auto-shrink distance on occlusion; fade blockers instead.
        if(mode==="god"||followsMode(mode))return pose.distance;
        cameraChecks++;
        const origin=new THREE.Vector3(...pose.target),dir=new THREE.Vector3(...cameraDirection(pose.yaw,pose.elevation));
        let want=geometryClearance(origin,dir,pose.distance,followsMode(mode));
        if(mapPlugin.walkArea)return want;
        want=Math.min(want,indoorCameraLimit(pose,cameraBounds));
        const stair=mapPlugin.stair;
        if(stair&&followsMode(mode))want=stairFollowLimit(pose.target,want,stair);
        let previous=0;
        for(let d=Math.min(.14,want);d>0;d=Math.min(d+.14,want)){
          const x=origin.x+dir.x*d,y=origin.y+dir.y*d,z=origin.z+dir.z*d;
          const inside=x>bnd.x0+.12&&x<bnd.x1-.12&&z>bnd.z0+.12&&z<bnd.z1-.12;
          const floor=clamp(Math.floor(y/FH),0,mapPlugin.floors-1);
          const aboveStair=stair&&stairEnvelope(stair,x,z)&&y>stairHeight(stair,FH,z)+.10;
          if(!inside||(!aboveStair&&y-floor*FH<=1.9&&!free(floor,x,z,.14,[[origin.x,origin.z]]))){
            want=previous;break;
          }
          if(d===want)break;
          previous=d;
        }
        return want;
      }
      function cameraEndpointAllowed(pose:ManualCameraPose,mode:ViewMode=cameraMode){
        const [x,y,z]=cameraPosition(pose);
        if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z))return false;
        if(mode==="god")return true; // Inspection may deliberately orbit underneath.
        if(y<.12)return false;
        // Keep the current main's wall-fade follow-camera behavior.
        if(mapPlugin.walkArea||followsMode(mode))return true;
        return x>bnd.x0+.08&&x<bnd.x1-.08&&z>bnd.z0+.08&&z<bnd.z1-.08&&y<mapPlugin.floors*FH-.04;
      }
      function checkedCameraPose(next:ManualCameraPose,mode:ViewMode,allowShorten:boolean,explicitPlacement:boolean){
        const safe=safeCameraDistance(next,mode);
        if(allowShorten&&safe<next.distance)next={...next,distance:safe};
        if(safe<next.distance-.01||next.distance<.14||!cameraEndpointAllowed(next,mode))return null;
        if(mode!=="god"&&!explicitPlacement&&!followsMode(mode)){
          // Sweep the actual displayed endpoint, never a hidden destination.
          const from=new THREE.Vector3(...cameraPosition(manualPose)),delta=new THREE.Vector3(...cameraPosition(next)).sub(from);
          const length=delta.length();
          if(length>.005){cameraChecks++;if(geometryClearance(from,delta.normalize(),length,followsMode(mode))<length-.012)return null;}
        }
        return next;
      }
      function requestCamera(next:ManualCameraPose,reason:string,allowShorten=false,explicitPlacement=false){
        const started=performance.now();
        let accepted=false;
        try{
          const checked=checkedCameraPose(next,cameraMode,allowShorten,explicitPlacement);
          if(!checked)return false;
          manualPose=checked;cameraChanged(reason);accepted=true;return true;
        }finally{
          cameraCpuMs+=performance.now()-started;
          if(!accepted){cameraRejected++;canvas.dataset.manualCameraReason="blocked:"+reason;}
          if(cameraInitialized)applyCamera();
          if(!accepted)publishManualCamera();
        }
      }
      function commitCameraView(next:ManualCameraPose,mode:ViewMode,reason:string,focus?:FloorFocus){
        const modeChanged=cameraMode!==mode,layerChanged=focus!==undefined&&displayedFloorFocus!==focus;
        cameraMode=mode;
        manualPose=next;
        if(focus!==undefined){
          displayedFloorFocus=focus;
          uiRef.current.setFloorFocus(focus);
        }
        if(modeChanged){viewModeRef.current=mode;setViewMode(mode);}
        if(modeChanged||layerChanged)applyVisibility();
        cameraChanged(reason);applyCamera();
      }
      /** Only explicit selections/presets enter this finite transition.
       * A safe same-layer blend sweeps each displayed intermediate endpoint.
       * Long, cross-floor and obstructed routes are covered cuts, not flights. */
      function beginCameraTransition(next:ManualCameraPose,mode:ViewMode,reason:string,focus?:FloorFocus,force=false){
        const started=performance.now(),cameraCostBefore=cameraCpuMs;
        try{
          const checked=force?next:checkedCameraPose(next,mode,true,true);
          if(!checked){cameraRejected++;canvas.dataset.manualCameraReason="blocked:"+reason;return false;}
          cancelCameraTransition(false);followCache=null;
          let kind:CameraTransitionKind=cameraTransitionKind(manualPose,checked,cameraMode,mode,FH,reduced||!cameraInitialized||!worldPlayable);
          // Open-map unlocked camera intentionally has no solid-mesh sweep.
          // Don't create a new interpolated flight there; use the checked cut.
          if(kind==="blend"&&mapPlugin.walkArea&&!followsMode(mode))kind="fade";
          // The layer and pose become visible together under the same cover.
          if(kind==="none"&&focus!==undefined&&focus!==displayedFloorFocus&&mode==="god"&&!reduced&&cameraInitialized&&worldPlayable)kind="fade";
          viewModeRef.current=mode;setViewMode(mode);
          uiRef.current.setFloorFocus(focus??displayedFloorFocus);
          if(kind==="none"){commitCameraView(checked,mode,reason,focus);return true;}
          transition={kind,from:manualPose,to:checked,mode,reason,floorFocus:focus,elapsed:0,
            duration:cameraBlendSeconds(manualPose,checked),phase:"out"};
          transitionStarted++;
          publishManualCamera();return true;
        }finally{cameraCpuMs+=Math.max(0,performance.now()-started-(cameraCpuMs-cameraCostBefore));}
      }
      function stepCameraTransition(dt:number){
        if(!transition)return false;
        if(!propsRef.current.worldActive||propsRef.current.worldHold||flagsRef.current.paused){
          cancelCameraTransition();return false;
        }
        const started=performance.now(),cameraCostBefore=cameraCpuMs;transitionSamples++;
        try{
          const tr=transition;
          if(reduced){
            const next=checkedCameraPose(tr.to,tr.mode,true,true);
            transition=null;maskView(0);
            if(next){transitionCompleted++;commitCameraView(next,tr.mode,tr.reason,tr.floorFocus);}
            else{viewModeRef.current=cameraMode;setViewMode(cameraMode);uiRef.current.setFloorFocus(displayedFloorFocus);cameraRejected++;transitionFailed++;publishManualCamera();}
            return true;
          }
          if(tr.kind==="blend"){
            tr.elapsed+=cameraTransitionDt(dt);
            const t=Math.min(1,tr.elapsed/tr.duration);
            const candidate=blendCameraPose(tr.from,tr.to,t);
            // Do not suddenly shorten the intermediate rig when a wall is
            // met: retain its last safe pose and make a covered, checked cut.
            const checked=checkedCameraPose(candidate,tr.mode,false,false);
            if(!checked){
              transitionFallbacks++;transition={...tr,kind:"fade",from:manualPose,elapsed:0,phase:"out"};
              publishManualCamera();return true;
            }
            if(t>=1){transition=null;transitionCompleted++;}
            commitCameraView(checked,tr.mode,tr.reason,tr.floorFocus);return true;
          }
          const fade=cameraFadeStep(tr.phase,tr.elapsed,dt);
          tr.elapsed=fade.elapsed;maskView(fade.opacity);
          if(fade.complete&&tr.phase==="out"){
            // A cut is displayed behind a full cover for at least this
            // frame, even when a slow device skips the nominal midpoint.
            const checked=checkedCameraPose(tr.to,tr.mode,true,true);
            tr.phase="in";tr.elapsed=0;
            if(checked)commitCameraView(checked,tr.mode,tr.reason,tr.floorFocus);
            else{cameraRejected++;transitionFailed++;tr.failed=true;viewModeRef.current=cameraMode;setViewMode(cameraMode);uiRef.current.setFloorFocus(displayedFloorFocus);
              canvas.dataset.manualCameraReason="blocked:"+tr.reason;}
          }else if(fade.complete){transition=null;if(!tr.failed)transitionCompleted++;maskView(0);}
          publishManualCamera();return true;
        }finally{
          const cost=performance.now()-started;
          transitionCpuMs+=cost;cameraCpuMs+=Math.max(0,cost-(cameraCpuMs-cameraCostBefore));
          // Unique per-render samples; no average substituted for a tail.
          canvas.dataset.cameraTransitionSample=JSON.stringify({sequence:transitionSamples,cpuMs:cost});
        }
      }
      function applyCamera(){
        // Initialize/validate once when the actual static asset meshes
        // are available. Only optional lock can translate the rig thereafter.
        // The validated building is sufficient to initialize the safe rig;
        // the active player need not await unrelated background portraits.
        if(!cameraInitialized&&(worldAssetsReady||mapPrepared)){
          cameraInitialized=true;
          if(cameraMode!=="god"){
            if(following())manualPose={...manualPose,target:subjectTarget(),distance:manualPose.zoomDistance};
            if(!requestCamera(manualPose,restoredCamera?"restore":"initial",!restoredCamera||following(),true)){
              const fallback=cameraPreset(firstTarget,firstYaw,THIRD_PERSON.pitch,THIRD_PERSON.distance);
              if(!requestCamera(fallback,"initial-safe",true,true)){
                cameraMode="god";viewModeRef.current="god";setViewMode("god");applyVisibility();
                manualPose=overviewPose();cameraChanged("initial-overview");
              }
            }
          }else cameraChanged(restoredCamera?"restore":"initial-overview");
        }
        if(!cameraDirty)return;
        const started=performance.now();cameraDirty=false;
        cam.position.set(...cameraPosition(manualPose));
        if(cameraMode==="god")cam.up.set(...godCameraBasis(manualPose.yaw,manualPose.elevation).up);
        else cam.up.set(0,1,0);
        cam.lookAt(new THREE.Vector3(...manualPose.target));
        const under=cameraMode==="god"&&(godUnderView?cam.position.y<.10:cam.position.y<-.06);
        if(under!==godUnderView){
          godUnderView=under;
          surroundings?.setUnderView(under);
        }
        canvas.dataset.godUnderView=String(godUnderView);
        const fov=cameraMode==="god"?viewFov(cam.aspect,"god",1):manualViewFov(cam.aspect);
        if(cam.fov!==fov){cam.fov=fov;cam.updateProjectionMatrix();}
        cam.updateMatrixWorld();cameraWrites++;
        persistedCamera=savedManualCamera(manualPose);
        cameraCpuMs+=performance.now()-started;publishManualCamera();
      }
      function alignLock(reason:string){
        followCache=null;
        if(!following())return true;
        const next={...manualPose,target:subjectTarget(),distance:manualPose.zoomDistance};
        const ok=beginCameraTransition(next,cameraMode,reason);
        noteFollowBlocked(!ok);publishManualCamera();return ok;
      }
      function setCameraLock(locked:boolean){
        if(cameraMode==="god"||propsRef.current.canControlBoss===false||!propsRef.current.worldActive||propsRef.current.worldHold)return;
        cancelCameraTransition();followPreference=locked;followCache=null;noteFollowBlocked(false);
        if(locked)alignLock("lock-person");
        // Unlock is an exact freeze. It never resets the user's world pose.
        propsRef.current.onCameraLockChange(locked);publishManualCamera();savePositions();
      }
      function stepLockedCamera(dt:number){
        if(!cameraInitialized||!worldPlayable||!following()||!propsRef.current.worldActive||
          propsRef.current.worldHold||flagsRef.current.paused)return;
        const started=performance.now();followFrames++;
        try{
          const target=followCameraTarget(manualPose.target,subjectTarget(),dt,manualPose.distance);
          const desired=manualPose.zoomDistance,yaw=manualPose.yaw,elevation=manualPose.elevation;
          const old=manualPose;
          const key=followCache;
          const same=!!key&&pointDistance(key.target,target)<1e-8&&key.yaw===yaw&&key.elevation===elevation&&key.desired===desired;
          // Fixed-view rule: lock distance strictly to user's zoomDistance.
          // Obstacles between camera and avatar fade via OcclusionFadeController.
          const distance=followCameraDistance(old.distance,desired,desired,dt);
          if(pointDistance(target,old.target)<1e-8&&Math.abs(distance-old.distance)<.001){followIdle++;return;}
          if(!same){followChecks++;followCache={target,yaw,elevation,desired,safe:desired};}
          noteFollowBlocked(false);
          manualPose={...old,target,distance};
          cameraChanged("locked-follow");
        }finally{followCpuMs+=performance.now()-started;}
      }
      function setMode(mode:ViewMode){
        if(activeCardroom())return;
        cancelCameraTransition(false);
        const previousMode=cameraMode;
        if(mode===previousMode){viewModeRef.current=mode;setViewMode(mode);return;}
        // Same actor: keep held keys/stick and their displayed-heading latch.
        // Avatar handover still releases the old actor's input below.
        if(previousMode!=="god"){lastPersonalPose=manualPose;lastPersonalMode=previousMode;}
        followCache=null;noteFollowBlocked(false);
        if(mode==="god"){overview();return;}
        const previous=previousMode==="god"&&lastPersonalPose?lastPersonalPose:manualPose;
        const distance=zoomLimit(previous.zoomDistance,cameraZoomLimits(mode,cameraBounds),THIRD_PERSON.distance);
        const restoreSameManual=previousMode==="god"&&lastPersonalPose!==null&&lastPersonalMode===mode&&!followsMode(mode);
        const next={...previous,target:followsMode(mode)?subjectTarget():previous.target,
          elevation:cameraElevation(previousMode==="god"&&lastPersonalPose&&lastPersonalMode===mode?previous.elevation:mode==="fps"?.08:THIRD_PERSON.pitch,mode),
          distance:restoredPersonalDistance(previous,distance,restoreSameManual),zoomDistance:distance};
        if(!beginCameraTransition(next,mode,"view-preset")){
          const fallback=safePersonPreset(mode);
          if(previousMode!=="god"||!fallback||!beginCameraTransition(fallback,mode,"view-preset-safe",undefined,true)){
            viewModeRef.current=previousMode;setViewMode(previousMode);publishManualCamera();
          }
        }
        savePositions();
      }
      // Selecting another person changes control and nothing in the view.
      function switchPerson(personId:number){
        if(activeCardroom())return;
        gymVisits.delete(personId);
        const a=actors.find(q=>q.person.id===personId);if(!a)return;
        if(loungerRun?.state&&loungerRun.actor.person.id!==personId){
          queueLoungerExit(()=>switchPerson(personId));held.clear();stickRef.current={right:0,forward:0};return;
        }
        held.clear();stickRef.current={right:0,forward:0};thirdMoveYaw=null;
        previousMotion.clear();
        if(control.active&&control.actorId!==personId)releaseControl();
        a.graceUntil=0;
        cancelCameraTransition();
        if(following())alignLock("lock-switch-person");
        savePositions();
      }
      function godIntent(){return transition?.mode==="god"?transition.to:cameraMode==="god"?manualPose:null;}
      function changeGodFloor(focus:FloorFocus,fit=false){
        if(mapPlugin.floors<=1||!propsRef.current.worldActive||propsRef.current.worldHold)return;
        const from=godIntent();
        if(!from){
          displayedFloorFocus=focus;uiRef.current.setFloorFocus(focus);publishManualCamera();savePositions();return;
        }
        const aspect=Math.max(1,wrap?.clientWidth??1)/Math.max(1,wrap?.clientHeight??1);
        const next=fit||focus==="all"?fitGodFloor(from,godBounds(focus),aspect):centerGodFloor(from,focus,mapPlugin.floors,FH);
        if(beginCameraTransition(next,"god",fit?"fit-floor":"select-floor",focus))
          uiRef.current.setZoneName(focus==="all"?"全屋":focus==="0"?"一楼":"二楼");
        savePositions();
      }
      function focusActorFloor(){
        const from=godIntent();
        if(!from||mapPlugin.floors<=1||!propsRef.current.worldActive||propsRef.current.worldHold)return;
        const a=controlledActor(),p=a.root.position,location=actorFloor(p,mapPlugin.floors,FH,mapPlugin.stair);
        // On the connecting flight both levels show the actor. Keep the
        // chosen floor; when viewing all, select the nearest landing.
        const focus=location==="stairs"?(displayedFloorFocus==="all"?(p.y>=FH/2?"1":"0"):displayedFloorFocus):location;
        if(beginCameraTransition({...from,target:[p.x,p.y+THIRD_PERSON.lookHeight,p.z]},"god","focus-actor-floor",focus))
          uiRef.current.setZoneName(location==="stairs"?"楼梯中":focus==="0"?"一楼":"二楼");
        savePositions();
      }
      function overview(){
        if(!beginCameraTransition(overviewPose(),"god","overview")){viewModeRef.current=cameraMode;setViewMode(cameraMode);return;}
        savePositions();
        uiRef.current.setZoneName(mapPlugin.floors>1?(displayedFloorFocus==="all"?"全屋":displayedFloorFocus==="0"?"一楼":"二楼"):mapPlugin.name);
      }
      function safePersonPreset(mode:ViewMode){
        // Owner 2026-12-27: hitting a wall is fine, occlusion fading
        // makes the wall transparent. Reset always uses the default
        // rear preset; the candidate swing is only a fallback if that
        // endpoint itself is invalid. Never refuse with a toast just
        // because a wall is behind the character.
        const a=controlledActor(),p=a.visualPose??motionPose(a);
        const target:CameraPoint=[p.x,p.y+THIRD_PERSON.lookHeight,p.z];
        const preset=cameraPreset(target,p.heading,mode==="fps"?.08:THIRD_PERSON.pitch,THIRD_PERSON.distance,mode);
        const [x,y,z]=cameraPosition(preset);
        if(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z)&&y>=.12)return preset;
        for(const c of resetCameraCandidates(p.heading)){
          const pose=cameraPreset(target,c.yaw,mode==="fps"?.08:c.elevation,c.distance,mode);
          const checked=checkedCameraPose(pose,mode,true,true);
          if(checked&&checked.distance>=1.1)return checked;
        }
        return null;
      }
      function focusPerson(){
        // Explicit reset, not continuous tracking. Force past the
        // collision check: OcclusionFadeController fades the wall.
        const next=safePersonPreset("boss");
        if(!next||!beginCameraTransition(next,"boss","reset-person",undefined,true)){
          notifyNavigation("重置视角受阻，请先手动调整位置");
        }
        savePositions();
      }
      function jumpZone(zoneId:string){
        const zone=mapPlugin.zones.find(z=>z.id===zoneId);if(!zone)return;
        const focus=mapPlugin.floors>1?(zone.floor===0?"0":"1"):undefined;
        const yaw=Math.atan2(zone.look[0]-zone.point[0],zone.look[1]-zone.point[1]);
        const aspect=Math.max(1,wrap?.clientWidth??1)/Math.max(1,wrap?.clientHeight??1);
        const distance=zoomLimit(11*clamp(1.3/Math.max(.4,aspect),1,1.7),cameraZoomLimits(cameraMode,cameraBounds),manualPose.distance);
        if(beginCameraTransition(cameraPreset([zone.point[0],walkHeight(zone.floor,zone.point[0],zone.point[1])+1.1,zone.point[1]],yaw,.78,distance),cameraMode,"zone",focus))
          uiRef.current.setZoneName(zone.name);
        savePositions();
      }
      function zoomBy(factor:number){
        if(flagsRef.current.paused||!worldPlayable||!Number.isFinite(factor)||!(factor>0)||factor===1)return;
        cancelCameraTransition();
        if(following()){
          // An explicit inward gesture at a wall starts at the actual
          // visible distance, so reversing does not pay off invisible
          // zoom debt. Merely walking never changes the requested zoom.
          const base=factor>1?Math.min(manualPose.distance,manualPose.zoomDistance):manualPose.zoomDistance;
          const desired=scaleZoom(Math.max(.14,base),factor,cameraZoomLimits(cameraMode,cameraBounds),true);
          requestCamera({...manualPose,distance:desired,zoomDistance:desired},"zoom",true);
          followCache=null;
        }else requestCamera(zoomManualCamera(manualPose,factor,cameraMode,cameraBounds),"zoom",true);
      }
      const ray = new THREE.Raycaster();
      ray.layers.enable(STATIC_PICK_LAYER);
      function physicalAction(bh:THREE.Intersection):ActionAnchor|undefined{
        if(!(bh.object instanceof THREE.Mesh)||!isObjectVisible(bh.object))return undefined;
        const mesh=bh.object;
        const material=Array.isArray(mesh.material)?mesh.material[bh.face?.materialIndex??0]:mesh.material;
        if(!material||!material.visible||material.transparent)return undefined;
        const p=bh.point;
        const matches=actionAnchors.filter(a=>(!a.station.lounger||loungerSupported(controlledActor(),a.station))&&a.meshHits?.some(rule=>{
          const box=rule.bounds;
          if(p.x<box[0]||p.y<box[1]||p.z<box[2]||p.x>box[3]||p.y>box[4]||p.z>box[5]||
             rule.material&&material.name!==rule.material)return false;
          // GLTFLoader appends numeric suffixes to deduplicate repeated
          // source node names. Never match arbitrary substring/mesh names.
          for(let o:THREE.Object3D|null=mesh;o;o=o.parent){
            if(o.name===rule.ancestorPrefix||
              o.name.startsWith(rule.ancestorPrefix+"_")&&/^(_\d+)+$/.test(o.name.slice(rule.ancestorPrefix.length)))return true;
          }
          return false;
        }));
        return matches.length===1?matches[0]:undefined;
      }
      function castRay(x: number, y: number, occlude = true): string | null {
        const rect = canvas.getBoundingClientRect();
        ray.setFromCamera(
          new THREE.Vector2(
            ((x - rect.left) / rect.width) * 2 - 1,
            1 - ((y - rect.top) / rect.height) * 2,
          ),
          cam,
        );
        const hits = ray.intersectObjects(targets, false);
        // Building occlusion: no clicking people/hotspots through
        // walls (transparent glass doesn't block).
        let buildingDist = Infinity;
        let firstVisibleBuilding:THREE.Intersection|undefined;
        if (building && occlude) {
          for (const bh of ray.intersectObject(building, true)) {
            if (!(bh.object instanceof THREE.Mesh)) continue;
            const mats: THREE.Material[] = Array.isArray(bh.object.material)
              ? bh.object.material
              : [bh.object.material];
            let node: THREE.Object3D | null = bh.object;
            let hidden = false;
            while (node) {
              if (!node.visible) hidden = true;
              node = node.parent;
            }
            if (hidden) continue;
            firstVisibleBuilding??=bh;
            if (mats.some((m) => m.transparent)) continue;
            buildingDist = bh.distance;
            break;
          }
        }
        // Keep the authored slabs solid when inspecting from below, even
        // if the rendering material presents only its upper triangle side.
        if(occlude&&godUnderView)buildingDist=Math.min(buildingDist,groundHit(x,y)?.distance??Infinity);
        const actionHit=hits.find(h=>String(h.object.userData.ownerId??"").startsWith("act:")&&h.distance<=buildingDist+(godUnderView?.025:.18)&&h.distance>.08&&isObjectVisible(h.object));
        // A legacy furniture card uses a broad invisible hotspot: it must
        // not consume a click on the smaller explicit action marker. Only
        // a nearer real person or actual building triangles may occlude it.
        const frontPerson=hits.find(h=>h.distance>.08&&String(h.object.userData.ownerId??"").startsWith("p:")&&isObjectVisible(h.object));
        // A direct action requires the actual first visible triangle, not
        // an invisible proxy through a wall or another furniture item.
        if(firstVisibleBuilding&&(!frontPerson||firstVisibleBuilding.distance<=frontPerson.distance+.1)){
          for(let n:THREE.Object3D|null=firstVisibleBuilding.object;n;n=n.parent){
            const id=n.userData.portalId as ExpansionPortalId|undefined;
            if(id&&doorIds.includes(id))return "door:"+id;
            if(compiledAnnex&&(!godUnderView||firstVisibleBuilding.distance<=buildingDist+.025)){
              for(const game of ["poker","mahjong"] as const)if(n.name==="annex-furniture-"+cardroomSpecs[game].table)return "table:"+game;
            }
          }
        }
        const direct=firstVisibleBuilding&&physicalAction(firstVisibleBuilding);
        if(direct&&firstVisibleBuilding&&(!godUnderView||firstVisibleBuilding.distance<=buildingDist+.025)&&(!frontPerson||firstVisibleBuilding.distance<=frontPerson.distance+.1))
          return "act:"+direct.station.id;
        if(actionHit&&(!frontPerson||actionHit.distance<=frontPerson.distance+.10))return actionHit.object.userData.ownerId as string;
        for (const h of hits) {
          if(h.distance>buildingDist+(godUnderView?.025:.45))continue;
          if (h.distance < 0.08) continue;
          if (!h.object.visible) continue;
          let node: THREE.Object3D | null = h.object;
          let hidden = false;
          while (node) {
            if (!node.visible) hidden = true;
            node = node.parent;
          }
          if (hidden) continue;
          const ownerId=h.object.userData.ownerId as string|undefined;
          // The old sofa card covers a broad invisible box. Genuine visible,
          // walkable floor within it must remain a ground-navigation target;
          // actual furniture, people and explicit action markers still win.
          if(occlude&&ownerId==="sofa"&&castGround(x,y))continue;
          return ownerId??null;
        }
        return null;
      }
      function isObjectVisible(o:THREE.Object3D){for(let n:THREE.Object3D|null=o;n;n=n.parent)if(!n.visible)return false;return true;}
      function groundHit(screenX:number,screenY:number):THREE.Intersection|undefined{
        if(!building)return undefined;
        const rect=canvas.getBoundingClientRect();
        ray.setFromCamera(new THREE.Vector2((screenX-rect.left)/rect.width*2-1,1-(screenY-rect.top)/rect.height*2),cam);
        // A ground tap may not pass through an actual wall, glass panel,
        // furniture, upper slab or underside. Query both triangle sides.
        const originalSides=new Map<THREE.Material,THREE.Side>();
        building.traverse(o=>{if(o instanceof THREE.Mesh)for(const m of Array.isArray(o.material)?o.material:[o.material])if(!originalSides.has(m)){originalSides.set(m,m.side);m.side=THREE.DoubleSide;}});
        let hit:THREE.Intersection|undefined;
        try{hit=ray.intersectObject(building,true).find(h=>h.distance>.02&&isObjectVisible(h.object));}
        finally{for(const [m,side] of originalSides)m.side=side;}
        return hit;
      }
      function exactGround(hit:THREE.Intersection|undefined):WalkStation|null{
        if(!hit||!hit.face)return null;
        const normal=hit.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();
        if(godUnderView&&normal.dot(ray.ray.direction)>=-1e-4)return null;
        const point=hit.point,s=mapPlugin.stair;
        if(s&&point.x>=s.x0&&point.x<=s.x1&&point.z>=s.zTop-.03&&point.z<=s.zBottom+.03){
          const def=s.pickTreads,mesh=hit.object as THREE.Mesh;
          const mats=Array.isArray(mesh.material)?mesh.material:[mesh.material];
          const mat=mats[hit.face.materialIndex??0]??mats[0];
          const group=def?mapPack?.group(def.group):undefined;
          let inGroup=false;
          for(let n:THREE.Object3D|null=hit.object;n;n=n.parent)if(group?.includes(n)){inGroup=true;break;}
          const authored=!!def&&inGroup&&!!mat&&def.materialPrefixes.some(p=>mat.name.startsWith(p));
          if(authored||stairInterior(s,point.z)){
            if(def&&!authored)return null;
            const tread=stairClickTarget(s,FH,point,normal,authored);
            if(!tread)return null;
            return {id:"ground",x:tread.x,z:tread.z,floor:clamp(Math.round(tread.y/FH),0,mapPlugin.floors-1),walkY:tread.y,yaw:0,action:"stand",zone:"ground"};
          }
        }
        if(normal.y<.65)return null;
        const floor=Math.round(point.y/FH);
        if(floor<0||floor>=mapPlugin.floors||Math.abs(point.y-floor*FH)>(mapPlugin.walkArea ? .26 : .16)||
          !free(floor,point.x,point.z,BODY_R))return null;
        const y=walkHeight(floor,point.x,point.z);
        if(mapPlugin.walkSupport&&y>floor*FH){
          // Match the actual authored surface ancestor as well as height.
          // A 13mm seam can reveal the base below a valid plank support.
          const sameSource=(sourceName:string)=>{
            for(let n:THREE.Object3D|null=hit.object;n;n=n.parent)if(n.name===sourceName||n.name.startsWith(sourceName+"_"))return true;
            return false;
          };
          if(!mapPlugin.walkSupport.some(r=>walkSupportContains(r,point.x,point.z)&&sameSource(r.sourceName)&&r.sourceMeshPrefixes.some(prefix=>hit.object.name.startsWith(prefix))&&Math.abs(point.y-r.y)<.025))return null;
        }
        return {id:"ground",x:point.x,z:point.z,floor,...(mapPlugin.walkSupport?{walkY:y}:{}),yaw:0,action:"stand",zone:"ground"};
      }
      // Strict picking is also used to disambiguate broad furniture card
      // hotspots. It must never use the directional fallback.
      function castGround(x:number,y:number){return exactGround(groundHit(x,y));}
      function requestWalk(target:WalkStation,label="",quiet=false){
        if(!worldPlayable)return false;
        if(propsRef.current.canControlBoss===false||flagsRef.current.paused||dialogueRef.current||!propsRef.current.worldActive)return false;
        const a=controlledActor(),pos=a.root.position;
        if(loungerRun?.state){
          if(target.id===loungerRun.station.id){queueLoungerExit(undefined,true);return true;}
          queueLoungerExit(()=>requestWalk(target,label,quiet));return true;
        }
        if(target.gymActivity&&!a.clips?.has(SCENE_ACTIVITY_CLIP[target.gymActivity])){notifyNavigation("角色运动动画未准备好");return false;}
        if(target.lounger&&!loungerSupported(a,target)){notifyNavigation("当前角色未通过该高躺椅安全校准");return false;}
        if(target.id!=="ground"&&stationBlocked(a,target)){notifyNavigation("这个位置有人或已被预留");return false;}
        if(control.seatTransition&&control.path.length){notifyNavigation("先完成当前座椅进出动作");return false;}
        const leaving=!a.walking?a.dest:null;
        const path=routeWithSeatAccess(pos,target,leaving);
        if(!path.length){if(!quiet){notifyNavigation("这里暂时走不过去");canvas.dataset.navigationRejected="unreachable";}return false;}
        const started=commitWalk(a,target,path,leaving,label,"direct");
        if(started&&target.lounger){
          loungerRun={actor:a,station:target,plan:target.lounger,state:null,clipsActive:new Set(),samplerOwned:false};publishLounger();
        }
        return started;
      }
      function commitWalk(a:Actor,target:WalkStation,path:PathPt[],leaving:MapStation|null,label:string,mode:"direct"|"clamped"){
        const pos=a.root.position;
        const redirect=control.active&&control.actorId===a.person.id&&control.path.length>0&&
          control.destination?.id==="ground"&&target.id==="ground"&&!control.seatTransition;
        const cue=control.locomotion;
        takeControl(a);clearManualDestination();
        if(redirect)control.locomotion=cue;
        a.dest=null;a.action="stand";a.walking=false;a.sipUntil=0;
        control.startAnchor=[pos.x,pos.z];control.destination=target;control.path=path;
        control.seatTransition=!!target.seatApproach||!!leaving?.seatApproach;
        control.targetLabel=label;control.persistent=true;control.lastInputAt=performance.now();
        goalMarker.position.set(target.x,stationY(target)+.035,target.z);goalMarker.visible=true;
        goalArrow.visible=target.id==="ground";
        canvas.dataset.navigationState="walking";
        canvas.dataset.navigationTarget=JSON.stringify({x:target.x,y:stationY(target),z:target.z,id:target.id});
        canvas.dataset.navigationRejected="";
        canvas.dataset.navigationFallback=mode;
        return true;
      }
      function requestGroundWalk(screenX:number,screenY:number){
        if(!building||propsRef.current.canControlBoss===false||flagsRef.current.paused||dialogueRef.current||!propsRef.current.worldActive)return;
        if(control.seatTransition&&control.path.length)return;
        const hit=groundHit(screenX,screenY),exact=exactGround(hit);
        if(compiledAnnex?.hasGym)canvas.dataset.expansionGroundHit=JSON.stringify({name:hit?.object.name??null,point:hit?.point.toArray()??null,exact:!!exact});
        // A bottom inspection tap must not move through an opaque slab or
        // project a sky tap onto a hidden level. Visible real floors still work.
        if(godUnderView&&!exact)return;
        if(loungerRun?.state){
          if(exact)queueLoungerExit(()=>requestWalk(exact,"",true));
          else queueLoungerExit(()=>requestGroundWalk(screenX,screenY));
          return;
        }
        // Always prefer a genuine clicked destination, including the
        // authored staircase and the selected visible floor.
        if(exact&&requestWalk(exact,"",true))return;
        const a=controlledActor(),pos=a.root.position,leaving=!a.walking?a.dest:null;
        const onSeat=!!leaving?.seatApproach&&Math.hypot(pos.x-leaving.x,pos.z-leaving.z)<.12;
        const access=onSeat&&leaving?seatAccess(leaving):null;
        if(onSeat&&!access)return;
        const start=access?{x:access.x,y:stationY(access),z:access.z}:{x:pos.x,y:pos.y,z:pos.z};
        const maxDist=Math.hypot(bnd.x1-bnd.x0,bnd.z1-bnd.z0);
        const floor=clamp(Math.round(start.y/FH),0,mapPlugin.floors-1);
        // A hidden actor on another level should not move on a sky tap.
        if(cameraMode==="god"&&displayedFloorFocus!=="all"&&Number(displayedFloorFocus)!==floor)return;
        const intent=hit?{x:hit.point.x,z:hit.point.z}:projectedGroundIntent(ray.ray.origin,ray.ray.direction,start,maxDist);
        const stair=mapPlugin.stair;
        const onStair=!!stair&&stairLane(stair,start.x)&&stairInterior(stair,start.z)&&Math.abs(start.y-stairHeight(stair,FH,start.z))<=.24;
        const next=(from:{x:number;y:number;z:number},x:number,z:number)=>{
          const y=groundFor(x,z,from,[[pos.x,pos.z]]);
          // Directional fallback is local. Authored low patches stay on the
          // same floor; ordinary multi-floor height changes still require stairs.
          if(y===null||(!onStair&&!mapPlugin.walkSupport&&Math.abs(y-start.y)>.035))return null;
          if(reservedLoungerBlocks(a,x,y,z))return null;
          return y;
        };
        let point=intent?furthestDirectionalGround(start,intent,maxDist,next):null;
        if(point&&stair&&stairLane(stair,point.x)&&stairInterior(stair,point.z)){
          // Finish on a tread centre, never half-way over the next riser.
          const centre={x:stair.centerX,z:stairTreadCenter(stair,point.z)};
          const checked=furthestDirectionalGround(start,centre,maxDist,next);
          point=checked&&Math.hypot(checked.x-centre.x,checked.z-centre.z)<.015?checked:null;
        }
        if(!point){
          // No reachable forward displacement: do not interrupt an in-flight
          // route or create an error toast for a harmless boundary tap.
          canvas.dataset.navigationFallback="stationary";
          canvas.dataset.navigationRejected="not-walkable";
          return;
        }
        const target:WalkStation={id:"ground",x:point.x,z:point.z,floor:clamp(Math.round(point.y/FH),0,mapPlugin.floors-1),walkY:point.y,yaw:0,action:"stand",zone:"ground"};
        // The line has already been tested with the same physical step
        // function at a finer interval than runtime movement. Commit that
        // line, not an A* shortcut around the obstacle to a hidden far side.
        const path:PathPt[]=[...(access?[[access.x,stationY(access),access.z] as PathPt]:[]),[point.x,point.y,point.z]];
        commitWalk(a,target,path,leaving,"","clamped");
      }
      let markerClock=0;
      function refreshActionAnchors(dt:number){
        markerClock+=dt;if(markerClock<.25)return;markerClock=0;
        const a=controlledActor(),p=a.root.position,floor=clamp(Math.round(p.y/FH),0,mapPlugin.floors-1);
        const permitted=propsRef.current.worldActive&&propsRef.current.canControlBoss!==false&&!flagsRef.current.paused&&!dialogueRef.current;
        // A dispenser grants a cup only when its actual machine mesh is
        // clicked, never by tapping a pickup-position ground hint.
        const nearby=actionAnchors.filter(o=>permitted&&!loungerRun?.state&&!o.station.coffeePickup&&(!o.station.lounger||loungerSupported(a,o.station))&&o.station.floor===floor&&
          (cameraMode!=="god"||displayedFloorFocus==="all"||Number(displayedFloorFocus)===floor)&&
          Math.abs(p.y-walkHeight(floor,p.x,p.z))<.05&&Math.hypot(o.station.x-p.x,o.station.z-p.z)<4.3&&
          !stationBlocked(a,o.station)&&!(control.pose&&a.dest?.id===o.station.id)&&
          (o.station.lounger?clearLine(floor,p.x,p.z,o.station.x,o.station.z,[],BODY_R):o.station.seatApproach?!!seatAccess(o.station)&&clearLine(floor,p.x,p.z,o.station.seatApproach[0],o.station.seatApproach[1],[[p.x,p.z]],BODY_R):clearLine(floor,p.x,p.z,o.station.x,o.station.z,[[p.x,p.z],[o.station.x,o.station.z]],BODY_R)));
        const selected=new Set(nearby.sort((x,y)=>Math.hypot(x.station.x-p.x,x.station.z-p.z)-Math.hypot(y.station.x-p.x,y.station.z-p.z)).slice(0,5));
        for(const o of actionAnchors)o.root.visible=selected.has(o);
        goalMarker.visible=control.active&&control.path.length>0&&!!control.destination&&
          (cameraMode!=="god"||displayedFloorFocus==="all"||Number(displayedFloorFocus)===control.destination.floor);
        canvas.dataset.availableActions=JSON.stringify([...selected].map(o=>({id:o.station.id,label:o.label,kind:o.kind,floor:o.station.floor})));
      }
      function handlePick(id: string | null) {
        if (!id) return;
        const p = propsRef.current;
        if(id.startsWith("door:")){
          const doorId=id.slice(5) as ExpansionPortalId;if(!doorIds.includes(doorId)||activeCardroom())return;
          const c=doorCenter(doorId),a=controlledActor();
          const targetZ=a.root.position.z<c.z?c.z+1.62:c.z-.94;
          requestWalk({id:"ground",floor:0,x:c.x,z:targetZ,yaw:0,action:"stand",zone:doorId==="gym"?"gym-entry":"cardroom"},
            doorId==="gym"?"健身房门":"棋牌室门");return;
        }
        if(id==="table:poker"||id==="table:mahjong"){
          if(p.worldActive&&p.canControlBoss!==false&&!dialogueRef.current&&!flagsRef.current.paused&&!activeCardroom())
            sceneApiRef.current?.cardroomSit(id==="table:poker"?"poker":"mahjong");
          return;
        }
        if(id.startsWith("act:")){
          // The existing near markers remain visual hints. A verified
          // visible physical mesh can be selected from farther away even
          // when no hint is visible; requestWalk enforces real routes.
          const action=actionAnchors.find(o=>o.station.id===id.slice(4));
          if(action)requestWalk(action.station,action.label);
          return;
        }
        if (id.startsWith("spot:")) {
          jumpZone(id.slice(5));
          return;
        }
        if (id.startsWith("p:")) {
          tapPerson(Number(id.slice(2)));
          return;
        }
        if (id.startsWith("desk:")) {
          const deskIndex = Number(id.slice(5));
          const member = peopleRef.current.find(
            (person) => !person.isBoss && person.kind === "desk" && person.deskIndex === deskIndex,
          );
          if (member) {
            const sceneMember = p.members.find((m) => m.id === member.id);
            if (sceneMember) p.onSelectMember(sceneMember);
          }
          return;
        }
        if (id === "boss" || id === "team") {
          p.onBossClick?.();
          return;
        }
        const hotspot = (
          ["announcements", "tasks", "meeting", "coffee", "sofa", "music", "portal"] as HotspotId[]
        ).find((h) => h === id);
        if (hotspot) p.onHotspot?.(hotspot);
      }

      const pointers = new Map<number, { x: number; y: number }>();
      let tap: { i: number; x: number; y: number; t: number; moved: boolean; button: number; modified: boolean } | null = null;
      let gesture: { dist:number; cx:number; cy:number; kind:"zoom"|"orbit"|null } | null=null;
      let gestureFrame:number|null=null, multiTouch=false;
      // Transient speech bubbles are real buttons. A second finger may
      // otherwise land on one that appeared after the first canvas touch,
      // leaving the scene with only one pointer and a false camera pan.
      const sceneTouches=new Set<number>(),speechTouches=new Map<number,Element>();
      let mixedSpeechTouch=false,blockedSpeechClicks=new WeakSet<Element>();
      const speechTarget=(target:EventTarget|null)=>{
        const el=target instanceof Element?target.closest("[data-scene-speech]"):null;
        if(el&&wrap.contains(el))return el;
        const control=target instanceof Element?target.closest("[data-office-toast-control]"):null;
        const officeRoot=wrap.closest("[data-hatch-space-root]");
        return control&&officeRoot?.contains(control)?control:null;
      };
      function onAnySceneTouchDown(e:PointerEvent){
        if(!propsRef.current.worldActive||!worldPlayable)return;
        const speech=speechTarget(e.target);
        if(e.pointerType!=="touch"){if(speech)blockedSpeechClicks.delete(speech);return;}
        if(e.target===canvas)sceneTouches.add(e.pointerId);
        else if(speech){if(!sceneTouches.size)blockedSpeechClicks.delete(speech);speechTouches.set(e.pointerId,speech);}
        if(sceneTouches.size&&speechTouches.size){
          // Speech-first mixed contact belongs to neither a click nor a
          // camera movement. Keep the latch until all touches release.
          mixedSpeechTouch=true;multiTouch=true;tap=null;gesture=null;
          for(const el of speechTouches.values())blockedSpeechClicks.add(el);
          if(gestureFrame!==null)cancelAnimationFrame(gestureFrame);
          gestureFrame=null;
        }
      }
      function onAnySceneTouchEnd(e:PointerEvent){
        if(e.pointerType!=="touch")return;
        sceneTouches.delete(e.pointerId);speechTouches.delete(e.pointerId);
        if(!sceneTouches.size&&!speechTouches.size)mixedSpeechTouch=false;
      }
      function onSpeechClickCapture(e:MouseEvent){
        const el=speechTarget(e.target);
        if(el&&e.detail!==0&&blockedSpeechClicks.has(el)){
          blockedSpeechClicks.delete(el);e.preventDefault();e.stopImmediatePropagation();
        }
      }
      function flushGesture(){
        if(gestureFrame!==null){cancelAnimationFrame(gestureFrame);gestureFrame=null;}
        if(flagsRef.current.paused||mixedSpeechTouch||pointers.size!==2||!gesture)return;
        const [a,b]=[...pointers.values()];
        if(!a||!b)return;
        const dist=Math.hypot(b.x-a.x,b.y-a.y),cx=(a.x+b.x)/2,cy=(a.y+b.y)/2;
        // Two events from one native multi-touch movement can arrive
        // separately. Accumulate them before sampling to avoid creating
        // artificial pan/zoom from a symmetric pair.
        if(!gesture.kind){
          gesture.kind=classifyGesture(Math.abs(dist-gesture.dist),Math.hypot(cx-gesture.cx,cy-gesture.cy));
        }
        if(!gesture.kind)return;
        if(gesture.kind==="zoom"){
          if(gesture.dist>=12&&dist>=12)zoomBy(dist/gesture.dist);
        }else if(cameraDragMode(cameraMode,false,following(),true)==="pan")panBy(cx-gesture.cx,cy-gesture.cy);
        else orbitBy(cx-gesture.cx,cy-gesture.cy);
        gesture={dist,cx,cy,kind:gesture.kind};
      }
      function clearGesture(){
        if(gestureFrame!==null)cancelAnimationFrame(gestureFrame);
        gestureFrame=null;gesture=null;multiTouch=false;
        if(wrap?.dataset)delete wrap.dataset.sceneTouchActive;
      }
      let lookDrag = false;
      const onPointerDown = (e: PointerEvent) => {
        if (flagsRef.current.paused||!worldPlayable) return;
        if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 2) return;
        cancelCameraTransition();
        canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if(e.pointerType==="touch")wrap.dataset.sceneTouchActive="true";
        if(mixedSpeechTouch){tap=null;multiTouch=true;return;}
        canvas.style.cursor = "grabbing";
        canvas.focus({ preventScroll: true });
        if (pointers.size === 1) {
          tap = { i: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false, button:e.button, modified:e.shiftKey||e.ctrlKey||e.metaKey||e.altKey };
          lookDrag = e.button === 2 || e.shiftKey;
        } else if (pointers.size === 2) {
          tap = null;multiTouch=true;
          const pts = [...pointers.values()];
          const a = pts[0] ?? { x: 0, y: 0 };
          const b = pts[1] ?? a;
          gesture = {
            dist: Math.hypot(b.x - a.x, b.y - a.y),
            cx: (a.x + b.x) / 2,
            cy: (a.y + b.y) / 2,
            kind:null,
          };
        }else{
          tap=null;multiTouch=true;
          if(gestureFrame!==null)cancelAnimationFrame(gestureFrame);
          gestureFrame=null;gesture=null;
        }
      };
      let lastHoverAt = 0;
      const onPointerMove = (e: PointerEvent) => {
        const prev = pointers.get(e.pointerId);
        if (!prev) {
          if (e.pointerType === "mouse" && !flagsRef.current.paused) {
            const now = performance.now();
            if (now - lastHoverAt > 90) {
              lastHoverAt = now;
              canvas.style.cursor = castRay(e.clientX, e.clientY, false) ? "pointer" : "grab";
            }
          }
          return;
        }
        if(flagsRef.current.paused||mixedSpeechTouch)return;
        let dx = e.clientX - prev.x;
        let dy = e.clientY - prev.y;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if(pointers.size===2&&gesture){
          if(gestureFrame===null)gestureFrame=requestAnimationFrame(flushGesture);
          return;
        }
        // A remaining finger after a pinch must never become a click
        // or start a new single-finger rotation until all fingers lift.
        if(multiTouch||pointers.size!==1)return;
        if(tap&&!tap.moved&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>6){
          // When God drag becomes unambiguous, include its accumulated
          // slop instead of dropping the first part of the grab.
          if(cameraMode==="god"){dx=e.clientX-tap.x;dy=e.clientY-tap.y;}
          tap.moved=true;
        }
        if (tap && !tap.moved) return;
        if(cameraDragMode(cameraMode,lookDrag,following())==="orbit")orbitBy(dx,dy);
        else panBy(dx,dy);
      };
      function panBy(dx:number,dy:number){
        cancelCameraTransition();
        requestCamera(panManualCamera(manualPose,dx,dy,Math.max(1,wrap?.clientHeight??1),cam.fov,cameraBounds,cameraMode),"pan");
      }
      function orbitBy(dx:number,dy:number){
        cancelCameraTransition();
        requestCamera(orbitManualCamera(manualPose,dx,dy,cameraMode),"orbit",following());
        followCache=null;
      }
      const endPointer = (e: PointerEvent, pick: boolean) => {
        const wasTap =
          pick && !multiTouch && !mixedSpeechTouch &&
          tap !== null &&
          tap.i === e.pointerId &&
          isTap(tap.button,tap.modified,tap.moved,Math.hypot(e.clientX-tap.x,e.clientY-tap.y),performance.now()-tap.t);
        if(pointers.has(e.pointerId)&&pick&&pointers.size===2&&gesture){
          pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
          flushGesture();
        }
        pointers.delete(e.pointerId);
        if(pointers.size<2){
          if(gestureFrame!==null)cancelAnimationFrame(gestureFrame);
          gestureFrame=null;gesture=null;
        }
        if (pointers.size === 0) {
          clearGesture();
          tap = null;
          lookDrag = false;
          canvas.style.cursor = "grab";
          savePositions();
        } else {
          tap = null;
        }
        if(wasTap){
          const id=castRay(e.clientX,e.clientY);
          if(id)handlePick(id);
          else if(propsRef.current.canControlBoss!==false&&!dialogueRef.current){
            requestGroundWalk(e.clientX,e.clientY);
          }
        }
      };
      const onPointerUp = (e: PointerEvent) => endPointer(e, true);
      const onPointerCancel = (e: PointerEvent) => endPointer(e, false);
      const onWheel = (e: WheelEvent) => {
        if (flagsRef.current.paused) {if(activeCardroom())e.preventDefault();return;}
        e.preventDefault();
        zoomBy(wheelZoom(e.deltaY,e.deltaMode,canvas.clientHeight));
      };
      const onContextMenu = (e: Event) => e.preventDefault();
      window.addEventListener("pointerdown",onAnySceneTouchDown,true);
      window.addEventListener("pointerup",onAnySceneTouchEnd,true);
      window.addEventListener("pointercancel",onAnySceneTouchEnd,true);
      window.addEventListener("click",onSpeechClickCapture,true);
      canvas.addEventListener("pointerdown", onPointerDown);
      canvas.addEventListener("pointermove", onPointerMove);
      canvas.addEventListener("pointerup", onPointerUp);
      canvas.addEventListener("pointercancel", onPointerCancel);
      canvas.addEventListener("lostpointercapture", onPointerCancel);
      canvas.addEventListener("wheel", onWheel, { passive: false });
      canvas.addEventListener("contextmenu", onContextMenu);

      const MOVE_KEYS = [
        "KeyW", "KeyA", "KeyS", "KeyD",
        "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
      ];
      const onKeyDown = (e: KeyboardEvent) => {
        const t = e.target as HTMLElement | null;
        if (
          t &&
          (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)
        ) {
          if (e.code === "Escape") uiRef.current.closeDialogue();
          return;
        }
        // Native keyboard activation of HUD buttons must not trigger a jump
        // or steal the Space/Enter default from an accessible disclosure.
        if(t?.closest("button,a,[role='button']")&&["Space","Enter","ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.code))return;
        if (flagsRef.current.paused||!worldPlayable) return;
        if (e.code === "Escape") {
          if(loungerRun){if(loungerRun.state)queueLoungerExit(undefined,true);else clearManualDestination();return;}
          if (dialogueRef.current) uiRef.current.closeDialogue();
          return;
        }
        if (e.code === "KeyV") {
          const next: ViewMode =
            viewModeRef.current === "fps"
              ? "boss"
              : viewModeRef.current === "boss"
                ? "god"
                : "fps";
          if (next !== "god" && propsRef.current.canControlBoss === false) return;
          // Route through React state so the segmented control agrees.
          viewModeRef.current = next;
          setViewMode(next);
          if (next === "god") uiRef.current.closeDialogue();
          setMode(next);
          return;
        }
        if (
          (e.code === "Space" || e.code === "KeyF") &&
          propsRef.current.canControlBoss !== false &&
          !dialogueRef.current
        ) {
          e.preventDefault();
          if(loungerRun){if(loungerRun.state)queueLoungerExit();else clearManualDestination();return;}
          const me = controlledActor();
          const now = performance.now();
          if (now >= me.actionUntil && !me.walking) {
            takeControl(me);
            if (e.code === "Space") {
              me.actionClip = "Jump";
              me.actionUntil = now + 1500;
            } else {
              const fun = FUN_CLIPS[me.lineIndex % FUN_CLIPS.length] ?? FUN_CLIPS[0];
              me.lineIndex++;
              if (fun) {
                me.actionClip = fun[0];
                me.actionUntil = now + fun[1];
              }
            }
          }
          return;
        }
        if (e.code === "KeyE" && propsRef.current.canControlBoss!==false && !dialogueRef.current) {
          const near = nearestMember(2.1);
          if (near) {
            uiRef.current.openDialogue(near.person.id);
            return;
          }
        }
        if (MOVE_KEYS.includes(e.code) || e.code === "KeyQ" || e.code === "ShiftLeft" || e.code === "ShiftRight") {
          e.preventDefault();
          held.add(e.code);
          return;
        }
        if (e.code === "KeyT" && cameraMode === "god") {
          cancelCameraTransition();
          const el=Math.abs(manualPose.elevation-Math.PI/2)<.01?godElevation(mapPlugin.godView.elevation):Math.PI/2;
          requestCamera({...manualPose,elevation:el},"top-view");savePositions();
          return;
        }
        if (e.code === "Equal" || e.code === "NumpadAdd") {
          zoomBy(1.25);
          return;
        }
        if (e.code === "Minus" || e.code === "NumpadSubtract") {
          zoomBy(1 / 1.25);
          return;
        }
        const digit = /^Digit([1-9])$/.exec(e.code);
        if (digit) {
          const actor = actors[Number(digit[1]) - 1];
          if (actor) tapPerson(actor.person.id);
        }
      };
      const onKeyUp = (e: KeyboardEvent) => held.delete(e.code);
      const onBlur = () => {
        held.clear();stickRef.current={right:0,forward:0};thirdMoveYaw=null;
        pointers.clear();sceneTouches.clear();speechTouches.clear();
        mixedSpeechTouch=false;blockedSpeechClicks=new WeakSet<Element>();
        tap = null;
        clearGesture();
        lookDrag=false;
      };
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      window.addEventListener("blur", onBlur);

      function nearestMember(maxDist: number): Actor | null {
        const me = controlledActor();
        const p = me.root.position;
        let best: Actor | null = null;
        let bestD = maxDist;
        for (const a of actors) {
          if (a.person.id === me.person.id) continue;
          if (Math.abs(a.root.position.y - p.y) > 1.4) continue;
          const d = Math.hypot(a.root.position.x - p.x, a.root.position.z - p.z);
          if (d < bestD) {
            bestD = d;
            best = a;
          }
        }
        return best;
      }

      // Manual movement of the selected person, camera-relative,
      // with wall/furniture collision (axis-separated slide).
      function updateManualLocomotion(a:Actor,travelled:number,dt:number){
        control.manualSpeed=travelled/dt;
        control.moving=travelled>.001;
        control.locomotion=locomotionCue(control.locomotion,dt,true,control.manualSpeed);
        if(control.moving){a.sipUntil=0;a.reactUntil=0;a.actionUntil=0;a.actionClip="";}
      }
      function stepBossControl(dt:number) {
        control.moving=false;control.running=false;control.manualSpeed=0;
        if(propsRef.current.canControlBoss===false||flagsRef.current.paused||dialogueRef.current){stickRef.current={right:0,forward:0};thirdMoveYaw=null;control.locomotion={grace:0,speed:0};return;}
        const keys={right:(held.has("KeyD")||held.has("ArrowRight")?1:0)-(held.has("KeyA")||held.has("ArrowLeft")?1:0),
          forward:(held.has("KeyW")||held.has("ArrowUp")?1:0)-(held.has("KeyS")||held.has("ArrowDown")?1:0)};
        const stick=stickRef.current;
        const usingStick=Math.hypot(stick.right,stick.forward)>.001;
        const motion=combineMovement(keys,stick);
        const ix=motion.right,iz=motion.forward,mag=Math.hypot(ix,iz),a=controlledActor(),pos=a.root.position;
        if(loungerRun?.state){if(mag>=.001)queueLoungerExit();control.locomotion={grace:0,speed:0};return;}
        thirdMoveYaw=thirdPersonMovementYaw(thirdMoveYaw,mag>=.001,manualPose.yaw);
        if(control.active&&control.destination&&control.path.length&&(mag<.001||control.seatTransition)){
          let rem=2.05*dt,travelled=0,blocked=false;
          const startX=pos.x,startZ=pos.z,dest=control.destination;
          const ignore:Pt[]=dest.lounger?(control.seatTransition&&control.startAnchor?[control.startAnchor]:[]):[control.startAnchor??[pos.x,pos.z],[dest.x,dest.z]];
          while(rem>1e-6&&control.path.length){
            const p=control.path[0]!,dx=p[0]-pos.x,dz=p[2]-pos.z,dd=Math.hypot(dx,dz);
            const exactSide=!!dest.lounger&&control.path.length===1;
            if(dd<.015&&(!exactSide||dd<1e-8)){
              if(Math.abs(pos.y-p[1])>(exactSide?1e-5:.25)||exactSide&&!free(dest.floor,p[0],p[2],BODY_R)){blocked=true;break;}
              control.path.shift();continue;
            }
            const move=Math.min(rem,.06,dd);
            const nx=exactSide&&move===dd?p[0]:pos.x+dx/dd*move,nz=exactSide&&move===dd?p[2]:pos.z+dz/dd*move;
            const y=groundFor(nx,nz,pos,exactSide?[]:ignore);
            if(y===null||reservedLoungerBlocks(a,nx,y,nz)){
              blocked=true;break;
            }
            if(doorBlocks(a,nx,nz))break;
            recordDoorPass(a,nx,nz);pos.set(nx,y,nz);
            travelled+=move;rem-=move;
            if(move===dd&&Math.abs(y-p[1])<.25)control.path.shift();
          }
          // Turn once per fixed tick from accepted displacement, not once
          // per collision sub-step (which differs near path corners).
          if(travelled>.001&&Math.hypot(pos.x-startX,pos.z-startZ)>.001)
            a.heading=stairTravelHeading(mapPlugin.stair,FH,pos,pos.z-startZ) ??
              swingTo(a.heading,Math.atan2(pos.x-startX,pos.z-startZ),1-Math.exp(-10*dt));
          a.phase+=travelled*7.4;updateManualLocomotion(a,travelled,dt);
          if(blocked){
            control.blockedFor+=dt;
            if(control.blockedFor>3){clearManualDestination();canvas.dataset.navigationState="blocked";notifyNavigation("路线被挡住了，请换个位置");}
            else if(Math.floor((control.blockedFor-dt)/.65)!==Math.floor(control.blockedFor/.65)){
              const stair=mapPlugin.stair;
              const occupiedStairLane=!!stair&&stairLane(stair,pos.x)&&stairInterior(stair,pos.z)&&
                Math.abs(pos.y-stairHeight(stair,FH,pos.z))<.25;
              // A single-file stair has no bypass. Replanning from a
              // partial tread may snap to the nearest node *behind* the
              // actor and make the visual camera bounce backwards. Keep
              // the accepted forward route while waiting for traffic.
              // Collision and the existing blocked timeout still apply;
              // a fresh user destination is free to reverse direction.
              if(!control.seatTransition&&!occupiedStairLane){const retry=routeWithSeatAccess(pos,dest);if(retry.length)control.path=retry;}
            }
          }else if(travelled>.001)control.blockedFor=0;
          if(!control.path.length&&control.destination){
            if(Math.hypot(pos.x-dest.x,pos.z-dest.z)<=(dest.lounger?1e-5:.08)&&Math.abs(pos.y-stationY(dest))<(dest.lounger?1e-5:.25)){
              const interaction=dest.id!=="ground";
              if(interaction&&stationBlocked(a,dest)){
                clearManualDestination();canvas.dataset.navigationState="blocked";notifyNavigation("这个位置已被占用");
              }else if(dest.lounger){
                clearManualDestination(true);control.moving=false;
                if(beginLoungerAtAnchor(a,dest))canvas.dataset.navigationArrived=JSON.stringify({x:pos.x,y:pos.y,z:pos.z,id:dest.id});
                else{canvas.dataset.navigationState="blocked";notifyNavigation("安全上椅条件已变化，暂不能使用这把躺椅");}
              }else{
                clearManualDestination();control.moving=false;control.pose=interaction;
                const pickup=dest.coffeePickup===true&&dest.action==="stand"&&propsRef.current.worldActive&&worldPlayable;
                if(pickup){
                  const now=Date.now(),prior=coffeeExpiry(a.coffeeUntil,now)||readCoffee(coffeeStorage(),a.person.id,now);
                  a.coffeeUntil=pickupCoffee(prior,now,true);
                  writeCoffee(coffeeStorage(),a.person.id,a.coffeeUntil);
                  if(!prior)a.sipUntil=performance.now()+COFFEE_SIP_MS;
                  a.dest=null;a.action="stand";a.heading=dest.yaw;control.pose=false;
                }else if(interaction){a.dest=dest;a.action=supportedStationAction(mapPlugin.id,dest.action,dest);a.heading=dest.yaw;control.destination=dest;
                  a.sipUntil=dest.action==="sip"&&coffeeExpiry(a.coffeeUntil,Date.now())?performance.now()+COFFEE_SIP_MS:0;
                }
                else {a.dest=null;a.action="stand";}
                canvas.dataset.navigationState=interaction&&!pickup?"interacting":"arrived";
                canvas.dataset.navigationArrived=JSON.stringify({x:pos.x,y:pos.y,z:pos.z,id:dest.id});
              }
            }else{clearManualDestination();canvas.dataset.navigationState="blocked";notifyNavigation("终点不可达，请换个位置");}
          }
          return;
        }
        if(mag<.001){
          control.locomotion={grace:0,speed:0};
          if(control.active&&!control.persistent&&!control.pose&&performance.now()-control.lastInputAt>IDLE_RELEASE_MS)releaseControl();
          return;
        }
        if(control.pose&&a.dest?.seatApproach){control.locomotion={grace:0,speed:0};const access=seatAccess(a.dest);if(access)requestWalk(access);return;}
        if(control.destination||control.pose){clearManualDestination();a.dest=null;a.action="stand";control.startAnchor=[pos.x,pos.z];}
        // A released joystick remains under owner control at rest, until
        // explicitly resuming autonomous patrol. Keyboard behaviour is preserved.
        takeControl();
        control.persistent=usingStick;
        const run = held.has("ShiftLeft") || held.has("ShiftRight") || (!usingStick&&mag > 0.92);
        control.running = run;
        const speed = (run ? 3.3 : 2.05) * Math.min(1, mag);
        // relativeMotion expects a direction. Apply radial strength once
        // in speed, not a second time in the vector.
        const {x:mx,z:mz}=relativeMotion(thirdMoveYaw??manualPose.yaw,ix/mag,iz/mag);
        const me=a;
        const stepX = mx * speed * dt;
        const stepZ = mz * speed * dt;
        const tryMove = (nx: number, nz: number): boolean => {
          const y=groundFor(nx,nz,pos,[control.startAnchor??[pos.x,pos.z]]);
          if (y === null||reservedLoungerBlocks(me,nx,y,nz)||doorBlocks(me,nx,nz)) return false;
          recordDoorPass(me,nx,nz);pos.x = nx;
          pos.z = nz;
          pos.y = y;
          return true;
        };
        const startX=pos.x,startZ=pos.z;
        const sub = Math.max(1, Math.ceil(Math.hypot(stepX, stepZ) / 0.06));
        for (let i = 0; i < sub; i++) {
          const sx = stepX / sub;
          const sz = stepZ / sub;
          if (!tryMove(pos.x + sx, pos.z + sz)) {
            if(doorWaiting.has(me.person.id))break;
            if (!tryMove(pos.x + sx, pos.z)&&!doorWaiting.has(me.person.id)) tryMove(pos.x, pos.z + sz);
          }
        }
        const moved=Math.hypot(pos.x-startX,pos.z-startZ);
        updateManualLocomotion(me,moved,dt);
        me.phase+=moved*7.4;
        // Both keyboard and stick turn toward actual movement. Rendering
        // follows that heading, but the continuous input basis stays latched.
        // A reversed accepted stair step must face down/up before
        // presentation; flat-ground turns keep their eased heading.
        if(control.moving)me.heading=stairTravelHeading(mapPlugin.stair,FH,pos,pos.z-startZ) ??
          swingTo(me.heading,Math.atan2(pos.x-startX,pos.z-startZ),1-Math.exp(-10*dt));
      }

      function stepVisitorCamera(dt:number){
        if(propsRef.current.canControlBoss!==false||cameraMode!=="god"||flagsRef.current.paused)return;
        const x=(held.has("KeyD")||held.has("ArrowRight")?1:0)-(held.has("KeyA")||held.has("ArrowLeft")?1:0);
        const z=(held.has("KeyS")||held.has("ArrowDown")?1:0)-(held.has("KeyW")||held.has("ArrowUp")?1:0);
        const d=Math.hypot(x,z);
        if(d>0){cancelCameraTransition();requestCamera(panManualCamera(manualPose,-x*dt*140/d,z*dt*140/d,Math.max(1,wrap?.clientHeight??1),cam.fov,cameraBounds,cameraMode),"keyboard-pan");}
      }
      function resize() {
        const w = wrap?.clientWidth ?? 0;
        const h = wrap?.clientHeight ?? 0;
        if (!w || !h) return;
        cam.aspect = w / h;
        // Responsive projection, never an automatic change of target,
        // orientation, world position or the user's zoom. God preserves
        // the last explicit overview projection until the next preset.
        if(cameraMode!=="god")cam.fov=manualViewFov(cam.aspect);
        cam.updateProjectionMatrix();
        publishManualCamera();
        profile=makeProfile(w,h);
        basePixelRatio=profile.ratio;
        pixelRatio=Math.max(profile.minRatio,Math.min(pixelRatio,basePixelRatio));
        if(renderer.getPixelRatio()!==pixelRatio)renderer.setPixelRatio(pixelRatio);
        renderer.setSize(w, h, false);
      }
      const ro = new ResizeObserver(resize);
      ro.observe(wrap);
      resize();
      applyVisibility();
      {const desired=desiredStations(),now=performance.now();
       for(const a of actors){stepActorMotion(a,0,desired,now);updateActorPose(a,0,now);}}
      // Initial pose is not a rendered-frame update.
      poseUpdates=0;mixerUpdates=0;
      applyCamera();

      sceneApiRef.current = {
        setMode,
        cardroomSelectedSeat:()=>{const a=controlledActor();return a.dest?.id.startsWith("annex-seat-")&&atCardroomSeat(a,a.dest.id)?a.dest.id.slice("annex-seat-".length):null;},
        gymOverview:()=>{if(compiledAnnex?.hasGym&&!activeCardroom())beginCameraTransition(overviewPose("all"),"god","gym-overview","all");},
        gymRoom:()=>{
          if(!compiledAnnex?.hasGym||activeCardroom())return;
          const bounds={x0:gymFence.gymX0,x1:gymFence.gymX1,z0:gymFence.originZ,z1:compiledAnnex.endZ,y0:0,y1:3};
          const target:CameraPoint=[(bounds.x0+bounds.x1)/2,1.1,(bounds.z0+bounds.z1)/2],yaw=mapPlugin.godView.yaw,elevation=.88;
          const aspect=Math.max(1,wrap!.clientWidth)/Math.max(1,wrap!.clientHeight);
          const distance=godFitDistance(bounds,target,yaw,elevation,viewFov(aspect,"god",1),aspect);
          beginCameraTransition(cameraPreset(target,yaw+PI,elevation,distance,"god"),"god","gym-room","0");
        },
        gymEntrance:()=>{if(compiledAnnex?.hasGym&&!activeCardroom())requestWalk({id:"ground",floor:0,x:gymFence.entry[0],z:gymFence.entry[1],yaw:0,action:"stand",zone:"gym-entry"},"健身房入口");},
        gymExercise:(activity)=>{
          if(!compiledAnnex?.hasGym||activeCardroom())return;
          const a=controlledActor();if(!a.clips?.has(SCENE_ACTIVITY_CLIP[activity])){notifyNavigation("当前角色运动动画尚未加载");return;}
          const choices=playerStations.filter(s=>s.gymActivity===activity&&!stationBlocked(a,s)).sort((x,y)=>Math.hypot(a.root.position.x-x.x,a.root.position.z-x.z)-Math.hypot(a.root.position.x-y.x,a.root.position.z-y.z));
          for(const st of choices)if(requestWalk(st,"健身房活动",true))return;
          notifyNavigation("该运动站点已占用或暂不可达");
        },
        gymBench:()=>{if(!compiledAnnex?.hasGym||activeCardroom())return;const s=playerStations.find(st=>st.id==="annex-seat-gym-bench");if(s)requestWalk(s,"更衣区休息");},
        gymInvite:()=>{
          if(!compiledAnnex?.hasGym||activeCardroom()||flagsRef.current.paused||propsRef.current.worldHold)return;
          const selected=controlledActor(),now=performance.now(),used=new Set([...gymVisits.values()].map(v=>v.station.id));
          const available=actors.filter(a=>a!==selected&&!gymVisits.has(a.person.id)&&a.model&&["idle","slacking"].includes(peopleRef.current.find(p=>p.id===a.person.id)?.status??""));
          let added=0;
          for(const type of ["run","lift","yoga"] as const){
            const actor=available.find(a=>a.clips?.has(SCENE_ACTIVITY_CLIP[type]));if(!actor)continue;
            const st=ALL_STATIONS.find(s=>s.gymActivity===type&&!used.has(s.id)&&!stationBlocked(actor,s)&&routeWithSeatAccess(actor.root.position,s,actor.walking?null:actor.dest).length>0);
            if(!st)continue;
            available.splice(available.indexOf(actor),1);used.add(st.id);actor.graceUntil=0;actor.forcedKey="__gym_invited";actor.retryIn=0;
            gymVisits.set(actor.person.id,{station:st,deadline:now+90_000,arrived:false});added++;
          }
          if(!added)notifyNavigation("暂时没有适合的空闲伙伴或运动站点");
        },
        cardroomOverview:()=>{if(!activeCardroom()){beginCameraTransition(overviewPose("all"),"god","cardroom-overview","all");}},
        cardroomEntrance:()=>{if(!activeCardroom())requestWalk({id:"ground",floor:0,x:0,z:8.15,yaw:0,action:"stand",zone:"cardroom"},"棋牌室入口");},
        cardroomSit:(game)=>{
          if(activeCardroom())return;
          const a=controlledActor(),choices=playerStations.filter(s=>cardroomSpecs[game].seatIds.some(id=>s.id==="annex-seat-"+id)&&!stationBlocked(a,s)).sort((l,r)=>Math.hypot(a.root.position.x-l.x,a.root.position.z-l.z)-Math.hypot(a.root.position.x-r.x,a.root.position.z-r.z));
          for(const s of choices)if(requestWalk(s,"棋牌室 · 入座",true))return;
          notifyNavigation("暂无可达空位，请先到一楼棋牌室");
        },
        switchPerson,
        setFloorFocus: changeGodFloor,
        fitFloor:()=>changeGodFloor(floorFocusRef.current,true),
        focusActorFloor,
        overview: () => overview(),
        focusPerson,
        setCameraLock,
        resumePatrol:()=>releaseControl(),
        changeMap:(id)=>{
          if(activeCardroom()||id===mapPlugin.id)return;
          cancelCameraTransition();
          if(loungerRun?.state)queueLoungerExit(()=>propsRef.current.onMapRequest(id));
          else{if(loungerRun)clearManualDestination();propsRef.current.onMapRequest(id);}
        },
        leaveLounger:()=>{if(loungerRun?.state)queueLoungerExit(undefined,true);else if(loungerRun)clearManualDestination();},
        deferLoungerDialogue:(id)=>{
          if(loungerRun?.state){queueLoungerExit(()=>uiRef.current.openDialogue(id));return true;}
          if(loungerRun)clearManualDestination();
          return false;
        },
        openDialogue: (memberId) => {
          dialogueMemberId = memberId;
          const a = actors.find((actor) => actor.person.id === memberId);
          if (a) {
            a.walking = false;
            a.path = [];
            a.reactUntil = 0;
            burstSparks(
              a.root.position.x,
              a.root.position.y + 1.12,
              a.root.position.z,
              parseColor(a.person.color, 0xe9b949),
            );
          }
          // Controlled person stops and faces them too.
          const me = controlledActor();
          takeControl(me);
          me.heading = a
            ? Math.atan2(
                a.root.position.x - me.root.position.x,
                a.root.position.z - me.root.position.z,
              )
            : me.heading;
        },
        closeDialogue: () => {
          dialogueMemberId = null;
          control.lastInputAt = performance.now();
        },
        showBubble: (personId, text) => uiRef.current.showLocalBubble(personId, text),
      };

      function atCardroomSeat(a:Actor,stationId:string){return !!a.model&&!a.walking&&a.dest?.id===stationId&&a.action==="rest"&&a.clipName==="SitDown"&&
        Math.hypot(a.root.position.x-a.dest.x,a.root.position.z-a.dest.z)<.09&&Math.abs(a.root.position.y-stationY(a.dest))<.1;}
      let lastProgress="",lastCardroomSync=0,lastTableVersion=-1;
      function syncCardroom(){
        if(!propsRef.current.worldActive||!worldPlayable||!compiledAnnex&&!tableView.active)return;
        const now=performance.now(),liveRound=cardroom.roundRef.current;
        const currentVer=liveRound?.version??-1;
        if(now-lastCardroomSync<125&&currentVer===lastTableVersion){
          if(tableView.active&&wrap!.clientWidth>=240&&wrap!.clientHeight>=280)tableView.resize({width:wrap!.clientWidth,height:wrap!.clientHeight});
          if(tableRevealAt){const t=(now-tableRevealAt)/180;maskView(t<1?Math.max(0,1-t):0);if(t>=1)tableRevealAt=0;}
          return;
        }
        lastCardroomSync=now;lastTableVersion=currentVer;
        const selected=controlledActor();
        const gymHere=!!compiledAnnex?.hasGym&&!selected.walking&&!!selected.dest&&
          (selected.dest.gymActivity||selected.dest.id==="annex-seat-gym-bench")&&
          Math.hypot(selected.root.position.x-selected.dest.x,selected.root.position.z-selected.dest.z)<.14;
        if(gymContextRef.current!==gymHere){gymContextRef.current=gymHere;setGymContext(gymHere);}
        const selectedSeat=selected.dest?.id?.startsWith("annex-seat-")&&atCardroomSeat(selected,selected.dest.id)?selected.dest.id:"";
        if(cardroomSeatUi.current!==(selectedSeat||null)){cardroomSeatUi.current=selectedSeat||null;setCardroomSeat(selectedSeat||null);}
        const r=activeCardroom();
        const tally=r?r.seats.map(s=>{
          const a=actors.find(a=>a.person.id===s.actorId),p=peopleRef.current.find(p=>p.id===s.actorId);
          return {seatId:s.seatId,id:s.actorId,at:!!a&&atCardroomSeat(a,"annex-seat-"+s.seatId),available:!s.robot||p?.status==="idle"||p?.status==="slacking"};
        }):[];
        const seated=tally.filter(s=>s.at&&s.available).length;
        const detail=r?(tally.some(s=>!s.available)?"有成员进入工作状态，请离桌重选":seated===r.seats.length?"人员已就位":"机器人正沿真实路径前往牌桌"):"";
        const key=r?seated+"/"+tally.length+detail:"";
        if(lastProgress!==key){lastProgress=key;setCardroomProgress(r?{seated,total:tally.length,detail}:null);}
        const old=tableView.active;
        if(r&&r.gameView&&(r.phase==="playing"||r.phase==="finished")&&seated===r.seats.length&&compiledAnnex&&wrap!.clientWidth>=240&&wrap!.clientHeight>=280){
          if(!old){cancelCameraTransition();held.clear();stickRef.current={right:0,forward:0};clearGesture();tableRevealAt=performance.now();}
          tableView.begin(r,compiledAnnex,{mapId:mapPlugin.id,revision:r.revision,mode:cameraMode,pose:manualPose,floor:displayedFloorFocus,locked:followPreference,fov:cam.fov},
             {width:wrap!.clientWidth,height:wrap!.clientHeight});
        }else if(old){tableView.end();tableRevealAt=performance.now();cameraDirty=true;}
        if(tableView.active!==tableCut){
          tableCut=tableView.active;
          if(tableCut){
            floorGroups.forEach((o,f)=>{if(o)o.visible=f===0;});
            if(annexEnvelope)annexEnvelope.visible=false;
            for(const o of godHidden)o.visible=false;
            ringGroup.visible=false;
            staticBatches?.syncVisibility();
          }else{if(annexEnvelope)annexEnvelope.visible=true;applyVisibility();}
        }
        if(tableRevealAt){const t=(performance.now()-tableRevealAt)/180;maskView(t<1?Math.max(0,1-t):0);if(t>=1)tableRevealAt=0;}
        canvas.dataset.cardroomRound=r?.id??"";
        canvas.dataset.cardroomPhase=r?.phase??"";
        canvas.dataset.cardroomSeating=JSON.stringify(tally);
        canvas.dataset.cardroomCamera=tableView.active?JSON.stringify({position:tableView.camera.position.toArray(),quaternion:tableView.camera.quaternion.toArray(),left:tableView.camera.left,right:tableView.camera.right,bottom:tableView.camera.bottom,top:tableView.camera.top}):"";
      }
      const v3 = new THREE.Vector3();
      function projectOverlays() {
        const w = wrap?.clientWidth ?? 0;
        const h = wrap?.clientHeight ?? 0;
        if (!w || !h) return;
        for (const a of actors) {
          const bubble = bubblesRef.current.find((b) => b.personId === a.person.id);
          if (!bubble) continue;
          const el = bubbleRefs.current.get(bubble.speech.id);
          if (!el) continue;
          const pos = a.visualPose??a.root.position;
          v3.set(pos.x, pos.y + 1.62, pos.z).project(cam);
          const otherFloor =
            cameraMode !== "god" &&
            Math.abs(pos.y - (manualPose.target[1]-THIRD_PERSON.lookHeight)) > 2;
          const visible =
            !otherFloor && a.root.visible &&
            v3.z > -1 &&
            v3.z < 1 &&
            Math.abs(v3.x) < 0.98 &&
            v3.y > -0.95 &&
            v3.y < 0.98;
          const hx = ((v3.x + 1) / 2) * w;
          const hy = ((1 - v3.y) / 2) * h;
          el.style.opacity = visible ? "1" : "0";
          el.style.display = visible ? "block" : "none";
          el.style.pointerEvents = visible ? "auto" : "none";
          el.style.transform = `translate(-50%,-100%) translate(${Math.round(clamp(hx, 78, Math.max(78, w - 78)))}px,${Math.round(Math.max(56, hy - 9))}px)`;
        }
      }

      let raf = 0;
      let last = performance.now();
      const runtimeClock=new RuntimeClock();
      // Frame-time based auto quality: web GPUs / software renderers
      // that cannot hold ~26fps step pixel ratio down, then drop
      // shadows, instead of freezing on a heavy first frame.
      let qualityEma = profile.targetMs;
      let qualityFrames = 0;
      let shadowsDropped = false;
      let manualSlow=0,guarded=false;
      function changeQuality(){
        if(!wrap)return;
        const next=propsRef.current.worldActive?propsRef.current.qualityMode:"auto";
        if(next===appliedQuality)return;
        appliedQuality=next;manualSlow=0;guarded=false;qualityFrames=0;
        profile=makeProfile(wrap.clientWidth,wrap.clientHeight);basePixelRatio=profile.ratio;
        pixelRatio=profile.ratio;qualityEma=profile.targetMs;
        if(renderer.getPixelRatio()!==pixelRatio)renderer.setPixelRatio(pixelRatio);
        if(next!=="hd")clearHD();
        applyTextureSampling();
        // Optional shadows stay dropped if device pressure already required it.
      }
      function adaptQuality(frameMs: number) {
        if(appliedQuality!=="auto"){
          manualSlow=slowManualFrames(manualSlow,frameMs);
          if(manualSlow>=6&&!guarded&&propsRef.current.worldActive){guarded=true;propsRef.current.onQualityGuard("画质过高导致连续严重卡顿，已切回自动；仍可重新选择精细档");}
          return;
        }
        frameMs=Math.min(frameMs,300); // sustained slow software frames must still adapt
        qualityEma = qualityEma * 0.92 + frameMs * 0.08;
        qualityFrames += 1;
        if (qualityFrames < 12) return;
        qualityFrames = 0;
        if (qualityEma > profile.targetMs*1.28 && !shadowsDropped && renderer.shadowMap.enabled) {
          // Shadows are optional; keep geometry and visual resolution first.
          shadowsDropped = true; sun.castShadow = false; renderer.shadowMap.enabled = false;
          scene.traverse(o=>{const m=(o as THREE.Mesh).material; for(const mat of Array.isArray(m)?m:m?[m]:[])mat.needsUpdate=true;});
        } else if (qualityEma > profile.targetMs*1.28 && pixelRatio > profile.minRatio) {
          pixelRatio = Math.max(profile.minRatio, pixelRatio - 0.12);
          renderer.setPixelRatio(pixelRatio);
        } else if (qualityEma < profile.targetMs*1.02 && pixelRatio < basePixelRatio) {
          pixelRatio = Math.min(basePixelRatio, pixelRatio + 0.1);
          renderer.setPixelRatio(pixelRatio);
        }
      }
      let firstFrame = true;
      let lastPosSave = 0;
      const onHideSave = () => {
        // A sleeping tab may not receive animation frames. Discard the
        // elapsed wall interval on both hide and resume, not just while
        // hidden frames happen to run.
        last=performance.now();runtimeClock.reset();previousMotion.clear();for(const a of actors)a.idleClockMs=0;stickRef.current={right:0,forward:0};held.clear();thirdMoveYaw=null;
        if (document.visibilityState === "hidden") {cancelCameraTransition();savePositions();}
      };
      reducedMotion.addEventListener("change",onReducedMotionChanged);
      document.addEventListener("visibilitychange", onHideSave);
      window.addEventListener("pagehide", savePositions);
      window.addEventListener("beforeunload", savePositions);
      let telemetryAt=0;
      let measuredAA=nativeAA,aaBufferKey="";
      const startupShell=document.getElementById("y2-startup");
      const coveringStyle=startupShell?getComputedStyle(startupShell):undefined;
      const hasCoveringShell=!!coveringStyle&&coveringStyle.position==="fixed"&&coveringStyle.display!=="none"&&coveringStyle.visibility!=="hidden";
      let deferredPreviewFrames=0;
      const deferCoveredDraw=()=>deferCoveredStartupDraw(propsRef.current.worldActive,worldPlayable,hasCoveringShell&&!!startupShell?.isConnected&&!startupShell.hidden,mapPrepared,readyRoles.has(controlledActor().person.id));
      const animate = (ms: number) => {
        raf = requestAnimationFrame(animate);
        if(document.visibilityState==="hidden") {last=ms;return;}
        // While a second context prepares, keep the current view and controls
        // alive at a lower frame rate, rather than doubling full GPU load.
        const minFrameMs=propsRef.current.worldHold?120:softwareRenderer?50:profile.phone?33:0;
        if (minFrameMs && ms - last < minFrameMs) return;
        const frameMs = ms - last;
        const dt = Math.min(0.20, Math.max(0, frameMs / 1000));
        last = ms;
        const sampleCpu=perf.sampleFrame(frameMs);
        const cpuStart=sampleCpu?performance.now():0;
        // Real wall frame time drives visual playback and camera, but
        // collision, walking and decision retries consume bounded fixed
        // simulation ticks. No CPU/GPU debt is accumulated after a stall.
        const tick=runtimeClock.advance(frameMs);
        globalT += dt;
        for(let step=0;step<tick.steps;step++){
          for(const actor of actors)previousMotion.set(actor.person.id,motionPose(actor));
          stepDoors(runtimeClock.stepSeconds);
          stepLounger(runtimeClock.stepSeconds);
          stepBossControl(runtimeClock.stepSeconds);
          const desired=desiredStations();
          for(const a of actors)stepActorMotion(a,runtimeClock.stepSeconds,desired,ms);
        }
        const oldPose=poseUpdates,oldMixers=mixerUpdates;
        const alpha=tick.remainderSeconds/runtimeClock.stepSeconds;
        for(const a of actors)updateActorPose(a,dt,ms,alpha);
        if(perf.enabled){poseFrames++;maxPoseUpdatesPerFrame=Math.max(maxPoseUpdatesPerFrame,poseUpdates-oldPose);maxMixerUpdatesPerFrame=Math.max(maxMixerUpdatesPerFrame,mixerUpdates-oldMixers);}
        stepFreeRound(ms);
        refreshActionAnchors(dt);
        if(goalMarker.visible){
          const pulse=reduced?1:1+.075*Math.sin(globalT*4);
          goalRing.scale.set(pulse,pulse,1);
          // Bound the billboard's apparent size on a close portrait screen
          // without making distant map-wide clicks unreadably small.
          const depth=Math.max(.25,cam.position.distanceTo(goalMarker.position));
          const size=Math.min(.72,Math.max(.16,2*Math.tan(cam.fov*PI/360)*depth*64/Math.max(1,canvas.clientHeight)));
          goalArrow.scale.set(size,size,1);
          goalArrow.position.y=.08+size*.5+(reduced?0:.045*Math.sin(globalT*4));
        }
        canvas.dataset.navigationMarkerVisible=String(goalMarker.visible&&goalArrow.visible);
        if (ms - lastPosSave > 1000) {
          lastPosSave = ms;
          savePositions();
        }
        stepSparks();
        stepVisitorCamera(dt);
        for(const object of mountedObjects)object.update({attentionCount:propsRef.current.attentionCount??0,
          musicPlaying:flagsRef.current.musicPlaying,time:globalT,dt,reduced});
        // Zone rings breathe in god view.
        if (ringGroup.visible && !reduced) {
          const pulse = 1 + 0.08 * Math.sin(globalT * 2.6);
          ringGroup.children.forEach((ring) => ring.scale.set(pulse, pulse, 1));
        }
        // A free camera shows the controlled model as any other actor.
        // Only the explicitly selected God floor limits visibility.

        if(taskBoards?.update(propsRef.current.taskBoardRows))
          canvas.dataset.taskBoards=JSON.stringify(taskBoards.snapshot());
        const simEnd=sampleCpu?performance.now():0;
        if(!stepCameraTransition(dt))stepLockedCamera(dt);
        {const occActor=controlledActor();
          const occEnabled=!tableView.active&&cameraMode!=="god"&&!!occActor&&!!cameraBlockerIndex&&worldPlayable;
          if(occEnabled&&occActor){
            const visualY=(occActor.model?.position.y??occActor.root.position.y)+.9;
            _occCamPos.copy(cam.position);
            _occTargetPos.set(occActor.root.position.x,visualY,occActor.root.position.z);
          }
          occlusionFade.update({
            index:mapPlugin.cameraOcclusion?cameraBlockerIndex:(openFollowIndex??cameraBlockerIndex),
            cameraPos:_occCamPos,targetPos:_occTargetPos,dt,nowMs:performance.now(),
            enabled:occEnabled,isNight:document.documentElement.dataset.officeTheme==="dark",isMobile:smallScreen,
            ...(doorIds.length?{dynamicVersion:doorOccluders.version,appendDynamicCandidates:appendDoorCandidates,expandDynamicHit:expandDoorHit,profileDetection:profileDoorDetection}:{}),
          });
          const occStats=occlusionFade.getStats();
          canvas.dataset.occlusionFadeActive=String(occStats.activeFadedCount);
          if(doorIds.length&&ms-telemetryAt>1000){let faded=0,maxAlpha=0;for(const [m,source] of doorSourceMaterials)if(m.material!==source){faded++;for(const mat of Array.isArray(m.material)?m.material:[m.material])maxAlpha=Math.max(maxAlpha,mat.opacity);}canvas.dataset.doorFadedMeshes=String(faded);canvas.dataset.doorFadeMaxAlpha=maxAlpha.toFixed(3);}
          canvas.dataset.occlusionDetectP95Ms=occStats.p95DetectMs.toFixed(3);
          if(profileDoorDetection)canvas.dataset.doorDetectSample=JSON.stringify({seq:occStats.detectCount,sampleCount:occStats.sampleCount,time:occStats.lastDetectAt,p95:occStats.p95DetectMs,segments:occlusionFade.getDetectionSegments()});
        }
        // Use the committed layer, including on the covered-cut frame.
        // Authoritative tread positions remain observable from either level.
        syncCardroom();
        const selected=controlledActor();
        for (const a of actors) {
          const location=actorFloor(a.root.position,mapPlugin.floors,FH,mapPlugin.stair);
          const visible=tableView.active?location==="0":cameraMode!=="god"||godActorVisible(displayedFloorFocus,location);
          a.root.visible=visible;
          if(a.model)a.model.visible=visible;
          if(a===selected&&lastActorFloor!==location){
            lastActorFloor=location;uiRef.current.setControlledFloor(location);canvas.dataset.controlledFloor=location;
          }
        }
        applyCamera();
        if(officeDisplays?.update(cam,ms,!worldPlayable||reduced||flagsRef.current.paused||propsRef.current.worldHold||!propsRef.current.worldActive))
          canvas.dataset.officeDisplays=JSON.stringify(officeDisplays.snapshot());
        // While the document shell completely covers the initial scene,
        // keep simulation/state and camera preparation but do not compile or
        // draw invisible partial worlds. No quality setting is changed.
        // If the host didn't keep the shell, retain its live loading preview.
        if(deferCoveredDraw()){
          deferredPreviewFrames++;perf.asset("coveredPreviewFramesDeferred",deferredPreviewFrames);
          return;
        }
        // Resize the drawing buffer BEFORE drawing the same frame. A post-
        // render setPixelRatio clears it, which previously exposed blank frames.
        changeQuality();syncHD();
        if(!propsRef.current.worldHold)adaptQuality(frameMs);
        const renderCam=tableView.active?tableView.camera:cam;
        staticBatches?.prepareFrame(renderCam,!renderer.shadowMap.enabled);
        const cameraEnd=sampleCpu?performance.now():0;
        try {renderer.render(scene, renderCam);}catch(err){
          const reason=err instanceof Error?err.message:String(err);
          failWorld(reason);
          if(propsRef.current.worldActive&&propsRef.current.qualityMode!=="auto")propsRef.current.onQualityGuard("高画质渲染失败，已切回自动；可重试3D场景");
          setWebglErrorDetail(reason);setWebglError(true);
          cancelAnimationFrame(raf);return;
        }
        const submitEnd=sampleCpu?performance.now():0;
        const submittedFrame=renderer.info.render.calls>0&&canvas.width>0&&canvas.height>0&&!renderer.getContext().isContextLost();
        // A transactional staged world still waits for ALL assets; early
        // play applies to the visible world only. Require collision/props,
        // initialized safe camera, the actual selected role and a real frame.
        if(!worldPlayable&&submittedFrame&&cameraInitialized&&((mapPrepared&&propsRef.current.worldActive&&readyRoles.has(controlledActor().person.id))||worldAssetsReady)){
          worldPlayable=true;canvas.dataset.worldPlayable="true";perf.mark("first-playable-frame");setPlayable(true);scheduleSurroundingsMount();
          if(assetStreamer){const s=assetStreamer.getStats();canvas.dataset.streamingEpoch=String(s.epoch);canvas.dataset.streamingResidentBytes=String(s.residentBytes);}
          if(propsRef.current.worldActive)finishStartup("playable");
          firstPlayableWake?.();
        }
        if(worldAssetsReady&&!worldReported&&submittedFrame) {
          worldReported=true;canvas.dataset.worldReady="true";
          if(propsRef.current.worldActive){saveMapId(mapPlugin.id);savePositions();}
          perf.mark("first-ready-frame");
          uiRef.current.setLoadStatus({stage:"ready",loaded:readyRoles.size,total:rolesTotal,attempt:1,packageSummary:packageLedger.text()});
          propsRef.current.onWorldReady();
        }
        // The adaptive buffer can change within the periodic UI statistics
        // interval. Publish sampling for the rendered backing size immediately,
        // and query GL only when dimensions/display scale actually change.
        const bufferKey=gl.drawingBufferWidth+"x"+gl.drawingBufferHeight;
        const displayKey=bufferKey+"/"+canvas.clientWidth+"x"+canvas.clientHeight+"/"+(window.devicePixelRatio||1);
        if(displayKey!==aaBufferKey){
          aaBufferKey=displayKey;measuredAA=readNativeAA(gl);
          const sample=aaDisplaySampling(measuredAA,gl.drawingBufferWidth,gl.drawingBufferHeight,canvas.clientWidth,canvas.clientHeight,window.devicePixelRatio||1);
          canvas.dataset.aaContext=measuredAA.antialias===null?"unknown":String(measuredAA.antialias);
          canvas.dataset.aaSamples=measuredAA.samples===null?"unknown":String(measuredAA.samples);
          canvas.dataset.aaDrawingBuffer=bufferKey;
          canvas.dataset.aaMode=sample.mode;
          canvas.dataset.aaSupersample=sample.factor.toFixed(3);
        }
        if(doorIds.length){
          canvas.dataset.expansionDoors=JSON.stringify({doors:doorIds.map(id=>({id,...doorController.get(id),center:doorCenter(id),
            leafAngles:doorVisuals.get(id)?.leaves.map(l=>l.rotation.y)??[]})),waiting:[...doorWaiting],stats:doorStats,
            gesturing:actors.filter(a=>doorGestureActors.has(a.person.id)).map(a=>({id:a.person.id,clip:a.clipName,
             phase:a.clips?.get("DoorOpen")?.time??0,rightArm:a.model?.getObjectByName("R_Forearm")?.quaternion.toArray(),position:a.root.position.toArray()}))});
        }
        if(ms-telemetryAt>1000) {
          telemetryAt=ms;
          const desired=desiredStations();
          canvas.dataset.npcMotion=JSON.stringify({reduced,actors:actors.map(a=>({
            id:a.person.id,status:peopleRef.current.find(p=>p.id===a.person.id)?.status??a.person.status,
            controlled:control.active&&control.actorId===a.person.id,desired:desired.get(a.person.id)?.id??null,
            graceMs:Math.max(0,a.graceUntil-ms),holdSeconds:Math.max(0,a.hold),walking:a.walking,
            action:a.action,dest:a.dest?.id??null,pathLength:a.path.length,
            coffeeRemainingMs:Math.max(0,coffeeExpiry(a.coffeeUntil,Date.now())-Date.now()),
            coffeeVisible:a.coffeeMug?.visible??a.cup.visible,coffeeBound:a.coffeeMug?.parent?.name==="R_Hand",coffeeClip:a.clipName??null,
            position:a.root.position.toArray(),...(compiledAnnex?.hasGym?{
              gymActivity:a.dest?.gymActivity??null,gymClip:a.clipName??null,gymPhase:a.clipName?a.clips?.get(a.clipName)?.time??null:null,
              gymLift:a.modelLift,gymLeftArm:a.model?.getObjectByName("L_Forearm")?.quaternion.toArray(),
              gymRightLeg:a.model?.getObjectByName("R_Shin")?.quaternion.toArray(),gymRightArm:a.model?.getObjectByName("R_Forearm")?.quaternion.toArray(),
              gymWeights:a.gymProps?.weights.map(o=>({visible:o.visible,parent:o.parent?.name})),
              gymBottle:a.gymProps?.bottle?{visible:a.gymProps.bottle.visible,parent:a.gymProps.bottle.parent?.name}:null,
              gymInvite:gymVisits.get(a.person.id)?.station.id??null,
            }:{}),...a.patrol
          }))});
          canvas.dataset.renderCalls=String(renderer.info.render.calls);
          canvas.dataset.renderTriangles=String(renderer.info.render.triangles);
          canvas.dataset.frameMs=qualityEma.toFixed(1);canvas.dataset.actualFrameMs=frameMs.toFixed(1);
          const cacheStats=assetCacheStats();canvas.dataset.cacheBytes=String(cacheStats.bytes);canvas.dataset.cacheLeases=String(cacheStats.leases);
          if(perf.enabled)canvas.dataset.navigationIndex=JSON.stringify({nodes:nodes.length,adjacencyEdges,rectangles:rectIndex.snapshot(),circles:circleIndex.snapshot(),nearest:nearestIndex.snapshot()});
          if(perf.enabled)canvas.dataset.runtimeClock=JSON.stringify({...runtimeClock.snapshot(),poseFrames,poseUpdates,mixerUpdates,maxPoseUpdatesPerFrame,maxMixerUpdatesPerFrame,actors:actors.length});
          if(perf.enabled)canvas.dataset.gamePerf=JSON.stringify(perf.snapshot({
            worldActive:propsRef.current.worldActive,stagedWorld:!propsRef.current.worldActive,activeWorldHeld:propsRef.current.worldHold,
            calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,
            bufferWidth:gl.drawingBufferWidth,bufferHeight:gl.drawingBufferHeight,cacheBytes:cacheStats.bytes,cacheLeases:cacheStats.leases,pinnedBytes:cacheStats.pinnedBytes,
            preflightMs:propsRef.current.preflightMs
          }));
          canvas.dataset.pixelRatio=renderer.getPixelRatio().toFixed(2);
          canvas.dataset.devicePixelRatio=String(window.devicePixelRatio||1);
          canvas.dataset.bufferSize=canvas.width+"x"+canvas.height;
          canvas.dataset.cssSize=canvas.clientWidth+"x"+canvas.clientHeight;
          canvas.dataset.qualityFloor=profile.minRatio.toFixed(2);
          canvas.dataset.qualityMode=appliedQuality;
          canvas.dataset.hdTextures=String(roleTextures.filter(b=>!!b.hd).length);
          canvas.dataset.hdFailed=String(roleTextures.filter(b=>b.failed).length);
          canvas.dataset.anisotropy=String(anisotropy());
          if(propsRef.current.worldActive){
            const dimensions=canvas.width+"×"+canvas.height+" · DPR "+renderer.getPixelRatio().toFixed(2);
            const hd=appliedQuality==="hd"?" · 高清贴图 "+canvas.dataset.hdTextures+"/"+roleTextures.length+(canvas.dataset.hdFailed!=="0"?"（部分使用标准贴图）":""):"";
            const aa=hasNativeMsaa(measuredAA)?"原生 MSAA "+measuredAA.samples+"×":knownNoMsaa(measuredAA)?"无原生 MSAA":"原生 MSAA 未确认";
            const sample=aaDisplaySampling(measuredAA,gl.drawingBufferWidth,gl.drawingBufferHeight,canvas.clientWidth,canvas.clientHeight,window.devicePixelRatio||1);
            setQualityInfo(dimensions+" · "+aa+(sample.superSampling?" · 超采样 "+sample.factor.toFixed(2)+"×":"")+hd);
          }
        }
        const overlayStart=sampleCpu?performance.now():0;
        projectOverlays();
        if(sampleCpu){
          const end=performance.now();
          perf.record({simulation:simEnd-cpuStart,cameraQuality:cameraEnd-simEnd,submit:submitEnd-cameraEnd,overlays:end-overlayStart,cpuTotal:end-cpuStart});
        }
        if (firstFrame) {
          firstFrame = false;
          setSceneReady(true);
        }
      };
      raf = requestAnimationFrame(animate);
      try {
        if(!deferCoveredDraw())renderer.render(scene, cam);
      } catch {
        // The animate loop / context-lost handler will surface it.
      }
      setSceneReady(true);

      return () => {
        disposed = true;roleRetryRef.current=null;firstPlayableWake?.();
        dropPrimaryInputs();clearHD();
        assetSession.close();
        savePositions();
        reducedMotion.removeEventListener("change",onReducedMotionChanged);
        document.removeEventListener("visibilitychange", onHideSave);
        window.removeEventListener("pagehide", savePositions);
        window.removeEventListener("beforeunload", savePositions);
        cancelAnimationFrame(raf);
        window.clearTimeout(contextRetryTimer);
        ro.disconnect();
        canvas.removeEventListener("webglcontextlost", onContextLost);
        window.removeEventListener("pointerdown",onAnySceneTouchDown,true);
        window.removeEventListener("pointerup",onAnySceneTouchEnd,true);
        window.removeEventListener("pointercancel",onAnySceneTouchEnd,true);
        window.removeEventListener("click",onSpeechClickCapture,true);
        delete wrap.dataset.sceneTouchActive;
        canvas.removeEventListener("pointerdown", onPointerDown);
        canvas.removeEventListener("pointermove", onPointerMove);
        canvas.removeEventListener("pointerup", onPointerUp);
        canvas.removeEventListener("pointercancel", onPointerCancel);
        canvas.removeEventListener("lostpointercapture", onPointerCancel);
        canvas.removeEventListener("wheel", onWheel);
        clearGesture();
        canvas.removeEventListener("contextmenu", onContextMenu);
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
        window.removeEventListener("blur", onBlur);
        sceneApiRef.current = null;
        for(const actor of actors) {
          actor.mixer?.stopAllAction();
          if(actor.mixer) actor.mixer.uncacheRoot(actor.mixer.getRoot());
        }
        for(const object of mountedObjects.splice(0))object.unmount();
        if(surroundingsTimer!==null){window.clearTimeout(surroundingsTimer);surroundingsTimer=null;}themeObserver?.disconnect();themeObserver=null;surroundings?.dispose();surroundings=null;assetStreamer?.dispose();occlusionFade.dispose();staticBatches?.dispose();
        officeDisplays?.dispose();
        taskBoards?.dispose();
        disposeObjectTrees(templateGltf?[scene,templateGltf.scene]:[scene]);
        envTarget?.dispose();
        renderer.dispose();
        try {
          renderer.forceContextLoss();
        } catch {
          // Context already lost; nothing to free.
        }
        tableView.end();transitionMask?.remove();
        canvas.remove();
      };
    }
    // Rebuild when the roster identity, the selected map plugin, or a
    // WebGL retry changes; status/music/speech flow through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rosterKey, sceneEpoch, mapId]);

  const dialogueMember = people.find((p) => p.id === dialogue?.memberId) ?? null;
  const safeBottom =
    "max(var(--bottom-padding, 0px), var(--twsa-safe-area-inset-bottom, 0px))";
  const safeTop="max(var(--top-padding, 0px), var(--twsa-safe-area-inset-top, env(safe-area-inset-top, 0px)))";
  const hudPalette=mapHudPalette(map.artDirection);
  const hudStyle={top:`calc(56px + ${safeTop})`,
    "--scene-hud-button":hudPalette.button,"--scene-hud-hover":hudPalette.hover,
    "--scene-hud-panel":hudPalette.panel+"f2","--scene-hud-active":hudPalette.active,
    "--scene-hud-active-ink":hudPalette.activeInk,"--scene-hud-focus":hudPalette.focus,
    "--scene-hud-ink":hudPalette.ink,"--scene-hud-notice":hudPalette.notice,"--scene-hud-link":hudPalette.link,
  } as CSSProperties;

  return (
    <div
      ref={wrapRef}
      className="group/scene absolute inset-0 overflow-hidden select-none"
      style={{ background: "#c9dbd4" }}
      role="group"
      aria-label={`${map.name}办公室场景`}
    >
      {!sceneReady && !webglError && (
        <div
          role="status"
          className="pointer-events-none absolute inset-0 z-[5] grid place-content-center bg-[var(--surface)] p-6 text-center"
        >
          <p className="text-base font-black text-[var(--text)]">正在打开{map.name}的门……</p>
          <p className="mt-1 text-sm text-[var(--dim)]">全员都在里面，马上就好。</p>
        </div>
      )}

      {/* Speech bubbles: just the words, small frosted pill. */}
      {!cardroomOpen&&bubbles.filter(b=>props.autonomyOwner||!b.speech.id.startsWith("autonomy-")).map(({ personId, speech, react }) => {
        const person = people.find((p) => p.id === personId);
        if (!person) return null;
        return (
          <button
            key={speech.id}
            ref={(el) => {
              if (el) bubbleRefs.current.set(speech.id, el);
              else bubbleRefs.current.delete(speech.id);
            }}
            type="button"
            data-scene-speech=""
            aria-label={`${person.name}说：${speech.text}`}
            onClick={() =>
              react ? openPersonDetail(personId) : props.onSpeechClick?.(personId, speech)
            }
            className="group-data-[scene-touch-active=true]/scene:pointer-events-none! absolute left-0 top-0 z-[6] max-w-[148px] rounded-xl rounded-bl-[4px] border bg-[var(--bubble-bg)] px-2 py-1 text-left text-[11px] font-medium leading-[1.35] text-[var(--text)] shadow-lg backdrop-blur-md backdrop-saturate-150 will-change-transform"
            style={{
              opacity: 0,
              display: "none",
              // Frosted-glass mask; border/glow in the person's jacket colour.
              borderColor: `${person.color}b3`,
              borderWidth: 1.5,
              boxShadow: `0 4px 18px ${person.color}40, inset 0 1px 0 rgba(255,255,255,.35)`,
            }}
          >
            <span className="bubble-pop line-clamp-2 block">{speech.text}</span>
          </button>
        );
      })}

      {/* All scene controls live under one gear. Important errors remain
          visible even with settings closed. No visible button captions. */}
      <div className="pointer-events-none absolute inset-x-3 z-10 flex max-h-[78dvh] flex-col items-end gap-1.5"
        style={{...hudStyle,display:cardroomOpen?"none":undefined}} data-office-hud=""
        onPointerDown={e=>e.stopPropagation()}
        onKeyDown={e=>{if(e.key==="Escape"&&settingsOpen){e.preventDefault();e.stopPropagation();if(hudPanel||mapMenuOpen||qualityMenuOpen)closeHud(true);else closeSettings();}}}>
        <div className="relative pointer-events-auto flex items-end flex-col gap-1.5 max-w-full" data-testid="scene-hud-toolbar">
          <SceneHudButton ref={settingsButton} icon="gear" label="场景设置" active={settingsOpen}
            aria-expanded={settingsOpen} aria-controls={hudId+"-settings"}
            className="rounded-full shadow-lg backdrop-blur-md"
            onClick={()=>settingsOpen?closeSettings():setSettingsOpen(true)}/>
          {settingsOpen&&<div id={hudId+"-settings"} role="region" aria-label="场景设置图标" className="max-w-full flex flex-col gap-1.5 rounded-2xl bg-[var(--scene-hud-panel)] p-2 shadow-2xl ring-1 ring-white/15 backdrop-blur-md">
            <div className="flex flex-wrap gap-1.5 justify-end" role="group" aria-label="场景选项">
              <SceneHudButton ref={infoButton} icon="info" label="地图信息 · 展开或收起" active={hudPanel==="info"} aria-expanded={hudPanel==="info"} aria-controls={hudId+"-info"} onClick={()=>toggleHud("info")}/>
              <SceneHudButton ref={helpButton} icon="help" label="操作与状态 · 展开或收起" active={hudPanel==="help"} aria-expanded={hudPanel==="help"} aria-controls={hudId+"-help"} onClick={()=>toggleHud("help")}/>
              <SceneHudButton ref={mapButton} icon="map" label="切换地图插件" active={mapMenuOpen} aria-expanded={mapMenuOpen} aria-controls={hudId+"-maps"} onClick={()=>{setHudPanel(null);setQualityMenuOpen(false);setMapMenuOpen(open=>!open);}}/>
              {props.autonomyOwner&&props.onOpenAutonomy&&<SceneHudButton icon="auto" label="AI 自由发挥开关" active={props.autonomyEnabled} onClick={()=>{closeSettings();props.onOpenAutonomy?.();}}/>}
              <SceneHudButton ref={qualityButton} icon={props.qualityMode==="hd"?"hd":props.qualityMode==="balanced"?"balanced":"quality"} label="切换画质档位" active={qualityMenuOpen} aria-expanded={qualityMenuOpen} aria-controls={hudId+"-quality"} onClick={()=>{setHudPanel(null);setMapMenuOpen(false);setQualityMenuOpen(open=>!open);}}/>
            </div>
            {props.onThemeMode&&<div className="flex flex-wrap justify-end gap-1.5 border-t border-white/10 pt-1.5" role="group" aria-label="界面主题">
              {(["system","light","dark"] as const).map(mode=><SceneHudButton key={mode} icon={mode==="system"?"system":mode==="light"?"sun":"moon"} label={mode==="system"?"主题 跟随系统":mode==="light"?"主题 浅色":"主题 深色"} active={(props.themeMode??"system")===mode} aria-pressed={(props.themeMode??"system")===mode} onClick={()=>props.onThemeMode?.(mode)}/>)}
            </div>}
            <div className="flex flex-wrap justify-end gap-1.5 border-t border-white/10 pt-1.5" role="group" aria-label="视角切换">
              <SceneHudButton icon="eye" label="低机位自由镜头" active={viewMode==="fps"} aria-pressed={viewMode==="fps"} disabled={!canControlBoss} onClick={()=>{closeSettings();switchMode("fps");}}/>
              <SceneHudButton icon="third" label="自由镜头（手动控制）" active={viewMode==="boss"} aria-pressed={viewMode==="boss"} disabled={!canControlBoss} onClick={()=>{closeSettings();switchMode("boss");}}/>
              <SceneHudButton icon="god" label="全屋俯瞰（一次定位）" active={viewMode==="god"} aria-pressed={viewMode==="god"} onClick={()=>{closeSettings();if(viewMode==="god")sceneApiRef.current?.overview();else switchMode("god");}}/>
          {canControlBoss&&<SceneHudButton icon={props.cameraLocked?"lock":"unlock"}
            label={viewMode==="god"?(props.cameraLocked?"全屋俯瞰 · 锁定跟随已暂停":"全屋俯瞰 · 未锁定"):
              props.cameraLocked?"解锁视角（人物位置跟随中）":"锁定视角（仅跟随人物位置）"}
            active={props.cameraLocked&&viewMode!=="god"} aria-pressed={props.cameraLocked&&viewMode!=="god"}
            data-testid="camera-position-lock"
            disabled={viewMode==="god"||!sceneReady||!playable||paused||!!dialogue||props.worldHold}
            className="rounded-full shadow-lg backdrop-blur-md"
            onClick={()=>{closeSettings();sceneApiRef.current?.setCameraLock(!props.cameraLocked);}}/>}
          {canControlBoss&&<SceneHudButton icon="focus" label="重置视角到当前人物（仅一次）"
            className="rounded-full shadow-lg backdrop-blur-md" disabled={!sceneReady||!playable||paused||!!dialogue}
            onClick={()=>{closeSettings();sceneApiRef.current?.focusPerson();}}/>}
              {canControlBoss&&<SceneHudButton icon="stick" label={joystickVisible?"隐藏虚拟摇杆":"显示虚拟摇杆"} active={joystickVisible} aria-pressed={joystickVisible} onClick={()=>{toggleJoystick();closeSettings();}}/>}

            </div>
          {viewMode==="god"&&map.floors>1&&<div role="group" aria-label="楼层显示" className="flex flex-col items-end gap-1 border-t border-white/10 pt-1.5">
            <span className="whitespace-nowrap px-1 text-[11px] font-bold text-[#fff5df]" data-testid="actor-floor">{floorFocus==="all"?"全屋":`${Number(floorFocus)+1}F`} · 人物：{controlledFloor==="stairs"?"楼梯中":`${Number(controlledFloor)+1}F`}</span>
            <div className="flex gap-1">
              {(["0","1","all"] as const).map(focus=><SceneHudButton key={focus} icon={focus==="all"?"all":focus==="0"?"floor1":"floor2"} label={focus==="all"?"显示双层全屋":`只看${Number(focus)+1}F`} active={floorFocus===focus} aria-pressed={floorFocus===focus} disabled={!playable} onClick={()=>switchFloorFocus(focus)}/>)}
            </div>
            <div className="flex gap-1">
              <SceneHudButton icon="fit" label="适配当前楼层" disabled={!playable} onClick={()=>sceneApiRef.current?.fitFloor()}/>
              {canControlBoss&&<SceneHudButton icon="focus" label="定位人物所在层" disabled={!playable||paused||!!dialogue} onClick={()=>sceneApiRef.current?.focusActorFloor()}/>}
            </div>
          </div>}

          </div>}
        </div>
        {settingsOpen&&hudPanel==="info"&&<section id={hudId+"-info"} role="region" aria-label="地图信息" className="pointer-events-auto max-h-[min(35dvh,320px)] w-72 max-w-full office-scroll-shell rounded-2xl bg-[var(--surface)] shadow-2xl ring-1 ring-black/10">
          <div className="office-scroll-body" tabIndex={0}>
          <div className="flex items-start justify-between gap-2"><div><h3 className="text-sm font-black text-[color:var(--scene-hud-ink)]">{map.name}</h3><p className="text-xs text-[var(--dim)]">{map.subtitle}</p></div>
            <SceneHudButton icon="close" label="收起地图信息" onClick={()=>closeHud(true)}/></div>
          {getMapFallbackReason()&&<p className="mt-2 text-xs font-medium text-[var(--danger-ink)]">地图不兼容，已返回默认地图</p>}
          {zoneName&&<p className="mt-2 text-xs text-[color:var(--scene-hud-ink)]">当前区域：{zoneName}</p>}
          <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">{map.description}</p>
          <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5">{map.credits.map(credit=>credit.url?<a key={credit.label} href={credit.url} target="_blank" rel="noopener noreferrer" className="text-[11px] text-[color:var(--scene-hud-link)] underline">{credit.label}</a>:<span key={credit.label} className="text-[11px] text-[var(--dim)]">{credit.label}</span>)}</div>
          </div>
        </section>}
        {settingsOpen&&hudPanel==="help"&&<section id={hudId+"-help"} role="region" aria-label="操作与状态" className="pointer-events-auto max-h-[min(35dvh,320px)] w-72 max-w-full office-scroll-shell rounded-2xl bg-[var(--surface)] shadow-2xl ring-1 ring-black/10">
          <div className="office-scroll-body" tabIndex={0}>
          <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-black text-[color:var(--scene-hud-ink)]">操作与状态</h3><SceneHudButton icon="close" label="收起操作与状态" onClick={()=>closeHud(true)}/></div>
          <p role="status" className="mt-2 rounded-lg bg-[var(--scene-hud-notice)] p-2 text-xs font-bold text-[color:var(--scene-hud-ink)]">{!canControlBoss?"观察模式":controlledAuto?`${controlledPerson?.name??"安静"}自由活动巡逻中`:`你正在控制${controlledPerson?.name??"安静"} · 点击地面或摇杆移动`}</p>
          {canControlBoss&&!controlledAuto&&<SceneHudButton icon="auto" label="恢复自由巡逻" onClick={()=>sceneApiRef.current?.resumePatrol()}/>}
          <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[var(--dim)]">
            <li><b>人物：</b>短点地面寻路，点家具、门或牌桌互动；WASD 移动，空格跳跃，摇杆可在设置里开启。{props.cameraLocked&&viewMode!=="god"?"锁定只跟随人物位置，不自动转向或重设缩放。":"当前镜头不随人物移动。"} </li>
            <li><b>锁定图标：</b>{viewMode==="god"?"全屋俯瞰暂不跟随；回到人物视角恢复偏好。":props.cameraLocked?"锁定中，拖动旋转、滚轮或捏合缩放；遇障碍淡出遮挡物。":"已解锁，左键或单指平移、右键或双指旋转，滚轮或捏合缩放。"} 准星一次重置默认视角；不会强制回正。</li>
            <li><b>全屋：</b>左键或单指上下左右360°环绕，右键或双指平移，滚轮或捏合缩放；从底部观察时实体楼板仍阻挡点选。楼层图标只切换可见层，再点全屋才重新取景。</li>
            <li><b>互动：</b>附近可用座位/工位会有微光，点击后走过去坐下或操作；地面点击可起身。点击人物与物件的既有功能保留。</li>
            <li><b>画质：</b>齿轮里的钻石图标切换自动、精细、高清；若设备卡顿自动保护可恢复。</li>
          </ul>
          </div>
        </section>}
        {settingsOpen&&qualityMenuOpen&&<section id={hudId+"-quality"} role="region" aria-label="画质设置" className="pointer-events-auto max-h-[min(34dvh,260px)] office-scroll-shell w-64 max-w-full rounded-2xl bg-[var(--surface)] shadow-2xl ring-1 ring-black/10">
          <div className="office-scroll-body" tabIndex={0}>
          <p className="text-xs font-black text-[color:var(--scene-hud-ink)]">渲染画质 · {QUALITY_LABEL[props.qualityMode]}</p><p className="text-[11px] text-[var(--dim)]">{qualityInfo||"等待首帧"}</p>
          <div className="mt-2 flex gap-2 justify-center">{(["auto","balanced","hd"] as const).map(mode=><SceneHudButton key={mode} icon={mode} label={"画质 "+QUALITY_LABEL[mode]} active={props.qualityMode===mode} aria-pressed={props.qualityMode===mode} onClick={()=>{props.onQualityMode(mode);closeHud(true);}}/>)}</div>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--dim)]">从左到右：自动 / 精细 / 高清。受设备与像素预算限制；严重卡顿会保护性切回自动。</p>
          </div>
        </section>}
        {settingsOpen&&mapMenuOpen&&<section id={hudId+"-maps"} role="region" aria-label="地图插件" className="pointer-events-auto max-h-[min(34dvh,300px)] office-scroll-shell w-64 max-w-full rounded-2xl bg-[var(--surface)] shadow-2xl ring-1 ring-black/10">
          <div className="office-scroll-body" tabIndex={0}>
          {props.autonomyOwner===false&&<GuestView api={worldApi}/>}
          <p className="text-xs font-black text-[color:var(--scene-hud-ink)]">{map.name} · 当前地图</p>
          <div className="mt-2 flex flex-wrap gap-2 justify-center">{MAP_PLUGINS.map(plugin=><SceneHudButton key={plugin.id} icon={plugin.id===studioId?"map":plugin.id==="y2-office"?"office":plugin.id==="qingyu-island"?"island":plugin.id==="lumen-station"?"rocket":"map"} label={`切换到地图${plugin.name}`} active={plugin.id===mapId} aria-pressed={plugin.id===mapId} onClick={()=>{closeSettings();switchMap(plugin.id);}}/>)}</div>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--dim)]">{MAP_PLUGINS.map(plugin=>plugin.name).join(" / ")}</p>
          </div>
        </section>}
        {getMapFallbackReason()&&!mapSwitchNotice&&<div role="alert" className="pointer-events-auto self-end max-w-64 rounded-xl bg-[var(--surface)] px-3 py-2 text-[11px] text-[var(--danger-ink)] shadow-lg">地图不兼容，已返回默认地图</div>}
        {props.qualityNotice&&<div role="status" className="pointer-events-auto self-end max-w-64 rounded-xl bg-[var(--surface)] px-3 py-2 text-[11px] text-[color:var(--scene-hud-ink)] shadow-lg">{props.qualityNotice}</div>}
        {mapSwitchNotice&&<div role={mapSwitchNotice.failed?"alert":"status"} className="pointer-events-auto self-end max-w-64 rounded-xl bg-[var(--surface)] px-3 py-2 text-[11px] font-medium text-[color:var(--scene-hud-ink)] shadow-lg">{mapSwitchNotice.text}</div>}
      </div>

      {joystickVisible&&canControlBoss&&props.worldActive&&!settingsOpen&&!dialogue&&!paused&&!cardroomOpen&&!webglError&&sceneReady&&playable&&
        <VirtualJoystick key={mapId+":"+controlledId}
          onChange={motion=>{stickRef.current=motion;}}
          style={{left:"max(14px, env(safe-area-inset-left, 0px))",bottom:`calc(${safeBottom} + 82px)`}}/>}
      {canControlBoss&&props.autonomyOwner===true&&props.worldActive&&loungerUi&&!dialogue&&!paused&&!webglError&&
        <button type="button" aria-label={loungerUi.exiting?"正在安全下椅":loungerUi.phase==="approaching"?"取消前往躺椅":"安全下椅"}
          disabled={loungerUi.exiting} onClick={()=>sceneApiRef.current?.leaveLounger()}
          className="absolute right-3 z-10 min-h-11 rounded-full bg-[#1f2d38]/90 px-4 py-2 text-sm font-bold text-white shadow-xl disabled:opacity-75"
          style={{bottom:`calc(${safeBottom} + 84px)`}}>{loungerUi.exiting?"正在安全下椅…":loungerUi.phase==="approaching"?"取消":"安全下椅"}</button>}
      {navigationNotice&&<div role="status" className="pointer-events-none absolute z-10 max-w-[80%] rounded-full bg-black/55 px-3 py-2 text-xs text-white shadow-lg" style={{left:"50%",transform:"translateX(-50%)",bottom:`calc(${safeBottom} + 78px)`}}>{navigationNotice.text}</div>}

      {gymContext&&!settingsOpen&&props.worldActive&&props.autonomyOwner===true&&compiledAnnex?.hasGym&&!cardroomOpen&&!dialogue&&!paused&&!webglError&&
        <GymHud disabled={!playable||!!props.worldHold} onInvite={()=>sceneApiRef.current?.gymInvite()}/>}
      {props.worldActive&&props.autonomyOwner===true&&props.cardroomRpc&&(compiledAnnex||cardroomOpen)&&(!settingsOpen||cardroomOpen)&&
        <CardroomHud round={cardroom.round} pending={cardroom.pending} error={cardroom.error} readySeat={cardroomSeat} progress={cardroomProgress}
          revision={props.worldExpansion?.revision??0} actorId={controlledId} blocked={!playable||paused===true||props.worldHold||!!dialogue||webglError}
          canStart={playable&&!props.worldHold&&!webglError&&!paused&&loadStatus.stage==="ready"}
          verifySeat={id=>sceneApiRef.current?.cardroomSelectedSeat()===id} commands={cardroom}/>}
      {/* Face-to-face dialogue panel. */}
      {dialogue && dialogueMember && (
        <div
          className="absolute inset-x-3 z-20 mx-auto max-w-md"
          style={{ bottom: `calc(${safeBottom} + 68px)` }}
          role="dialog"
          aria-label={`和${dialogueMember.name}对话`}
        >
          <div className="sheet-in overflow-hidden rounded-3xl bg-[var(--surface)] shadow-2xl ring-1 ring-black/10 backdrop-blur-md">
            <div className="flex items-center gap-2.5 px-4 pb-2 pt-3">
              <span
                aria-hidden="true"
                className="grid h-9 w-9 shrink-0 place-content-center rounded-full text-sm font-black text-white"
                style={{ background: dialogueMember.color }}
              >
                {dialogueMember.name.slice(0, 1)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-black text-[var(--text)]">
                  {dialogueMember.name}
                </p>
                <p className="text-[11px] text-[var(--dim)]">
                  {STATUS_LABEL[dialogueMember.status]}
                  {dialogue.relayedNote ? " · 已收到本人身份核验回复" : ""}
                </p>
              </div>
              <button
                type="button"
                aria-label="结束对话"
                className="shrink-0 rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-xs font-bold text-[var(--dim)] transition-transform active:scale-95"
                onClick={closeDialogue}
              >
                结束
              </button>
            </div>
            <div className="mx-2 max-h-44 space-y-1.5 overflow-y-auto overscroll-contain px-2 pb-2" tabIndex={0}>
              {dialogue.messages.length === 0 && (
                <p className="py-1 text-sm text-[var(--dim)]">
                  你走到{dialogueMember.name}面前了，说点什么吧。
                </p>
              )}
              {dialogue.messages.map((message, i) => (
                <div
                  key={i}
                  className={`flex ${message.from === "boss" ? "justify-end" : "justify-start"}`}
                >
                  <span
                    className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-sm leading-relaxed ${
                      message.from === "boss"
                        ? "rounded-br-md bg-[var(--accent)] text-[var(--on-accent)]"
                        : "rounded-bl-md bg-[var(--surface-alt)] text-[var(--text)]"
                    }`}
                  >
                    {message.text}
                  </span>
                </div>
              ))}
              {dialogue.sending && (
                <p role="status" className="text-xs text-[var(--dim)]">
                  正在等待{dialogueMember.name}本人的身份回执，派发不代表送达…
                </p>
              )}
              {dialogue.error && (
                <p role="alert" className="text-xs font-medium text-[var(--danger-ink)]">
                  {dialogue.error}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 px-4 pb-2">
              {QUICK_LINES.map((line) => (
                <button
                  key={line}
                  type="button"
                  aria-label={`对${dialogueMember.name}说：${line}`}
                  disabled={dialogue.sending}
                  className="rounded-full bg-[var(--surface-alt)] px-2.5 py-1 text-xs font-medium text-[var(--dim)] transition-transform active:scale-95 disabled:opacity-50"
                  onClick={() => void sendDialogue(line)}
                >
                  {line}
                </button>
              ))}
            </div>
            <form
              className="flex items-center gap-2 px-3 pb-3"
              onSubmit={(e) => {
                e.preventDefault();
                void sendDialogue(dialogueText);
              }}
            >
              <input
                {...FIELDS.encounterChat.message}
                aria-label={`对${dialogueMember.name}说的话`}
                value={dialogueText}
                onChange={(e) => setDialogueText(e.target.value)}
                placeholder={`对${dialogueMember.name}说…`}
                className="min-w-0 flex-1 rounded-full border border-[var(--control-border)] bg-[var(--input)] px-3.5 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--link)]"
              />
              <button
                type="submit"
                aria-label="发送对话"
                disabled={dialogue.sending || !dialogueText.trim()}
                className="shrink-0 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[var(--on-accent)] transition-transform active:scale-95 disabled:opacity-50"
              >
                发送
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Loading pill with real progress (building, then people). */}
      {(loadStatus.stage !== "ready"||!!loadStatus.packageSummary) && !webglError && (
        <div
          className="pointer-events-none absolute left-3 z-10"
          style={{ bottom: `calc(${safeBottom} + 196px)` }}
        >
          {loadStatus.stage === "failed" || loadStatus.stage === "degraded" ? (
            <button
              type="button"
              aria-label="资产加载异常，点击重试"
              title={loadStatus.detail}
              className="pointer-events-auto rounded-2xl bg-[#a8432a]/95 px-3.5 py-2 text-left text-xs font-bold text-white shadow-lg ring-1 ring-white/40 backdrop-blur-md transition-transform active:scale-95"
              onClick={() => {
                if(loadStatus.stage==="degraded"&&roleRetryRef.current){roleRetryRef.current();return;}
                setSceneReady(false);setPlayable(false);
                setSceneEpoch((e) => e + 1);
              }}
            >
              {loadStatus.stage==="degraded"?`部分角色资源失败（${loadStatus.loaded}/${loadStatus.total}），点这里重试`:"场景加载失败，点这里重试"}
              {loadStatus.packageSummary&&<small className="block max-w-[min(15rem,65vw)] break-words font-medium">{loadStatus.packageSummary}</small>}
              {loadStatus.detail&&<span className="office-scroll-contrast block max-h-[34dvh] max-w-[min(18rem,calc(100vw-4rem))] overflow-y-auto overscroll-contain whitespace-pre-wrap break-all text-left text-[10px] font-normal leading-snug" title={loadStatus.detail}>{loadStatus.detail}</span>}
            </button>
          ) : (
            <div
              role="status"
              data-testid={loadStatus.stage==="ready"?"startup-complete":undefined}
              className="pointer-events-none rounded-2xl bg-[#16382e]/85 px-3.5 py-2 text-xs font-bold text-[#ffefd5] shadow-lg ring-1 ring-[#fff4cc]/25 backdrop-blur-md"
            >
              {loadStatus.stage === "ready"?"当前场景资源已全部就绪":loadStatus.stage==="building"?`${map.name}场景加载中…`:`人物模型加载中 ${loadStatus.loaded}/${loadStatus.total}`}
              {loadStatus.packageSummary&&<small className="block max-w-[min(15rem,65vw)] break-words font-medium">{loadStatus.packageSummary}</small>}
              {loadStatus.resourceDetail&&<small className="block max-w-[min(15rem,65vw)] break-words font-medium" >{loadStatus.resourceDetail}</small>}
              {loadStatus.attempt > 1 ? `（第 ${loadStatus.attempt} 次重试）` : ""}
              {loadStatus.resourceBytes&&<progress className="block h-2 w-36 accent-[#e9c46a]" aria-label="当前资源下载进度" value={loadStatus.resourceBytes.loaded} max={loadStatus.resourceBytes.total}/>}
            </div>
          )}
        </div>
      )}

      {webglError && (
        <div className="absolute inset-0 z-20 grid place-content-center bg-[var(--surface)] p-6 text-center">
          <p className="font-black text-[var(--text)]">这台设备没能打开 3D 场景</p>
          <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
            {map.name}的功能都在下面，点开照样用。
          </p>
          {webglErrorDetail && (
            <p className="mx-auto mt-2 max-w-md break-words text-[11px] leading-relaxed text-[var(--dim)]">
              原因：{webglErrorDetail}
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              aria-label="重新打开 3D 场景"
              className="rounded-full bg-[var(--danger-solid)] px-4 py-2 text-sm font-bold text-white transition-transform active:scale-95"
              onClick={() => {
                contextRetryRef.current = { count: 0, windowStart: 0 };
                setWebglError(false);
                setWebglErrorDetail("");
                setSceneReady(false);
                setSceneEpoch((e) => e + 1);
              }}
            >
              重新打开 3D 场景
            </button>
            {(
              [
                ["tasks", "任务板"],
                ["meeting", "会议桌"],
                ["announcements", "公告栏"],
                ["coffee", "咖啡角"],
                ["music", "唱片机"],
                ["sofa", "休息区"],
                ["portal", "传送门"],
              ] as [HotspotId, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-label={`打开${label}`}
                className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[var(--on-accent)] transition-transform active:scale-95"
                onClick={() => props.onHotspot?.(id)}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              aria-label="打开团队"
              className="rounded-full bg-[#7c4a12] px-4 py-2 text-sm font-bold text-white transition-transform active:scale-95"
              onClick={() => props.onBossClick?.()}
            >
              团队
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
