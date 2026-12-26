import type {OfficeDisplayProfile} from "../engine/officeDisplays";
import type {TaskBoardSurface} from "../engine/taskBoardData";
import type { MapArtDirection } from "../engine/mapArtDirection";
// ---------------------------------------------------------------------------
// 地图插件模板 (map plugin template)
//
// The office scene is an engine; a map is data. Everything map-specific —
// the building model, floors, stations people sit/stand at, colliders,
// stairs, camera zones, clickable hotspots, lighting — lives in one
// OfficeMapPlugin object, and OfficeScene.tsx renders and simulates
// whichever plugin is selected without knowing which map it is.
//
// To add a new map later:
//   1. Copy y2Office.ts to a new file in this folder (e.g. loftOffice.ts).
//   2. Drop the building model into client/src/assets/ as a pre-gzipped
//      .glb.gz (gzip -9 model.glb) and declare it as `modelAsset`.
//      Model conventions: metres, Y up, floor 0 slab top at y=0, each
//      upper floor `floorHeight` higher; name floor groups so
//      `floorGroupPatterns` can find them (for the god-view 1F/2F focus),
//      and name roof/exterior-shell nodes so `godHidePatterns` can hide
//      them in god view (dollhouse section). Nodes whose name contains
//      "KEEP_" are never hidden (windows you want to keep).
//   3. Fill in stations (where each role sits/stands), colliders (rects
//      people must walk around; `seat: true` for chairs/sofas/desks a
//      person may sit in), zones (god-view jump points + floor rings),
//      hotspots (invisible click boxes wired to office functions), and
//      the stair ramp if the map has more than one floor.
//   4. Register the plugin in ./index.ts (MAP_PLUGINS). It then appears
//      in the in-scene 地图 switcher automatically; the choice is kept
//      in this browser.
//
// Yaw convention everywhere: heading θ, forward = (sin θ, cos θ) in XZ.
// Facing +Z (south) θ=0, +X (east) θ=π/2, −Z (north) θ=π, −X θ=−π/2.
// ---------------------------------------------------------------------------

import type { LoungerPlan } from "../engine/loungerMotion";
import type { AssetResource } from "../plugins/types";
import type { SceneObjectPlugin } from "./sceneObjects";
import type { NodeAddressGroup } from "../plugins/mapPack";

/** What a person does at a station (drives the character clip). */
export type StationAction = "type" | "meet" | "rest" | "sip" | "stand";

export interface MapStation {
  id: string;
  floor: number;
  x: number;
  z: number;
  yaw: number;
  action: StationAction;
  zone: string;
  /** Extra lift (m) for seated clips on tall stools; default by action. */
  seatLift?: number;
  /** Authored support pose, not inferred from station IDs; absent keeps legacy behaviour. */
  restPose?: "sit" | "recline";
  /** Calibrated authored seat front and unobstructed approach on the floor. */
  seatForward?:number;
  seatApproach?:readonly [number,number];
  tailLift?:number;
  /** A calibrated high lounger uses a separate motion plan, never
   * a normal seat collision exemption. Station x,z are its approach. */
  lounger?:LoungerPlan;
  /** Only role geometries measured against this furniture and approach. */
  loungerRoleIds?:readonly string[];
  /** Explicit player-only arrival at a real coffee dispenser. */
  coffeePickup?:true;
}

/** Axis-aligned footprint people walk around. */
export interface MapCollider {
  floor: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /**
   * Seat furniture (chair, sofa, desk bench): ignored only within ~0.9m
   * of the traveller's own start/destination so they can sit down and
   * get up, while everyone else routes around it.
   */
  seat?: boolean;
  label?: string;
  /** Extra body clearance for thin tall partitions. */
  clearance?:number;
}

export interface MapCircleCollider {
  floor: number;
  x: number;
  z: number;
  r: number;
  seat?: boolean;
  label?: string;
}

/** God-view jump point; also drawn as a clickable floor ring. */
export interface MapZone {
  id: string;
  name: string;
  floor: number;
  point: [number, number];
  /** The camera looks from `point` toward this XZ when jumping here. */
  look: [number, number];
  ring?: boolean;
}

/**
 * Invisible click box wired to an office function. `id` is a HotspotId
 * ("tasks" | "announcements" | "meeting" | "coffee" | "sofa" | "music" |
 * "portal"), "boss" (team drawer), or "desk:<deskIndex>".
 */
export interface MapHotspot {
  id: string;
  floor: number;
  x: number;
  /** Centre height above the floor slab. */
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

/**
 * Straight stair ramp between floor 0 and floor 1: walking from
 * (centerX, zBottom) to (centerX, zTop) climbs one floorHeight.
 * Entry is only possible at the two landings (side edges are guarded).
 */
export interface MapStair {
  x0: number;
  x1: number;
  centerX: number;
  zBottom: number;
  zTop: number;
  /** Physical number of steps and character half-width clearance. */
  treads?:number;
  railClearance?:number;
  tailLift?:number;
  /** Optional authored source for click selection of tread/riser, not rail. */
  pickTreads?: {group:string;materialPrefixes:readonly string[]};
}

/** A verified visible source mesh and its precise world-metre interaction area. */
export interface MapInteractionMeshHit {
  ancestorPrefix:string;
  material?:string;
  bounds:readonly [number,number,number,number,number,number];
}
export interface MapInteraction {
  stationId:string;
  label:string;
  kind:"sit"|"work"|"coffee"|"rest";
  markerHeight?:number;
  meshHits?:readonly MapInteractionMeshHit[];
}
/** Bounded, measured horizontal ground patches (metres, single outdoor
 * floor only). Distinct visible plank top/base levels and gaps; they never
 * broaden the authored walkArea or static colliders. */
export interface MapWalkSupport {
  x0:number;x1:number;z0:number;z1:number;y:number;
  /** Real sanitized ancestor of supplied GLB ground meshes. */
  sourceName:string;
  sourceMeshPrefixes:readonly string[];
}
export interface OfficeMapPlugin {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  /**
   * Scene background written into the encounter-dialogue prompt: where
   * everyone is, what the place is for, how to talk about it. The boss
   * walks into this scene, so members answer in its context.
   */
  background: string;
  credits: { label: string; url?: string }[];
  /** Active map pack; embedded furnishings/materials are owned by this manifest. */
  modelAsset: AssetResource;
  /** Optional game art profile for this map only; geometry stays original. */
  artDirection?: MapArtDirection;
  /** Indoor outer wall clearance for the chibi model's actual head width. */
  wallClearance?:number;
  /** Actual static geometry used to limit person camera segments. */
  cameraOcclusion?:{nodeNameIncludes:readonly string[];materialNameIncludes:readonly string[];clearance:number;
    /** Local, authored gaps in otherwise solid interior shell. Closed with the existing named building material, hidden with the God cutaway. */
    seals?:readonly {id:string;x:number;y:number;z:number;width:number;height:number;depth:number;materialPrefix:string}[];
    /** Keep the third person camera inside the physical stair corridor (map units/radians). */
    stairCamera?:{inset:number;maxSideYaw:number}
  };
  /** Explicit authored seats only: not every NPC anchor is a user action. */
  interactions?:readonly MapInteraction[];
  /** Player-only operation targets, never part of NPC home/idle/meeting pools. */
  interactionStations?:readonly MapStation[];
  schemaVersion: 1;
  engineVersion: 1;
  coordinates: "metre-y-up-forward-z";
  requiredCapabilities: readonly ("building"|"physics"|"navigation"|"two-floor"|"hotspots")[];
  nodeGroups: readonly NodeAddressGroup[];
  /** Optional existing GLB screen surfaces; maps without them stay unchanged. */
  taskBoards?:readonly TaskBoardSurface[];
  officeDisplays?:OfficeDisplayProfile;
  /** Required, static room groups eligible for render-only instance batches. */
  staticBatchGroupIds?:readonly string[];
  /** Optional meter-sized spatial cells within a static outdoor group. */
  staticBatchCellMeters?:number;
  sceneObjects: SceneObjectPlugin[];
  /** Shift the model so its walking surface sits at y=0. */
  modelYOffset?: number;
  /**
   * Outdoor walk area (from the source map's own safe() rule): a disc
   * around the origin plus an optional dock rectangle, in metres.
   * Points outside are not walkable even inside `bounds`.
   */
  walkArea?: { radius: number; dock?: [number, number, number, number] };
  /** Optional actual outdoor ground support heights; default slab remains unchanged. */
  walkSupport?:readonly MapWalkSupport[];
  floors: number;
  floorHeight: number;
  /**
   * Manual-control collision radius (m) from the source map's own
   * safe()/groundFor() rule (Y2 0.20, island 0.18). Nav routing uses
   * `navRadius` (a touch wider, the chibi model's visual half-width)
   * so walkers don't graze furniture corners.
   */
  bodyRadius?: number;
  navRadius?: number;
  bounds: { x0: number; x1: number; z0: number; z1: number };
  /** Where the boss starts / greets on entry. */
  spawn: MapStation;
  stations: {
    bossSeat: MapStation;
    /** Where the boss stands to present during a discussion. */
    bossBoard: MapStation;
    /** Member desks in assignment order (desk-kind members take these). */
    desks: MapStation[];
    meet: MapStation[];
    sofa: MapStation[];
    coffeeStools: MapStation[];
    /** Behind-the-counter / coffee-corner station (大宝's home). */
    coffeeBack: MapStation;
    /** Design seat (Gemini's home). */
    designSeat: MapStation;
    /** Extra shared standing/sitting spots idle people wander to. */
    wander: MapStation[];
  };
  colliders: MapCollider[];
  circles: MapCircleCollider[];
  stair?: MapStair;
  zones: MapZone[];
  /** Scene activities people can do, keyed by zone id. Characters
   * arriving at a stand station in that zone perform the configured
   * activity clip. New maps declare their own; unlisted zones fall
   * back to zone-name semantics in engine/sceneActivity. */
  sceneActivities?: Record<string, "sip"|"photo"|"chat"|"greet"|"cheer"|"point">;
  hotspots: MapHotspot[];
  /**
   * Node-name substrings hidden in god view (roof / exterior shell /
   * outside panorama) so the dollhouse section reads. Ancestors whose
   * name contains "KEEP_" exempt their subtree.
   */
  godHidePatterns: string[];
  /** Envelope meshes whose material name contains this stay visible
   *  in god view (the Y2 floor slabs use material "F02" — hiding them
   *  made the whole building see-through). */
  godKeepMaterialIncludes?: string;
  /**
   * Node-name prefixes per floor group, for the god-view floor focus
   * (1F/2F show only the corresponding floor groups).
   */
  floorGroupPatterns: string[];
  environment: {
    background: number;
    fog: number;
    /** FogExp2 density; 0 = no fog (both source maps ship fog-free —
     *  fog was washing the office white on web). */
    fogDensity?: number;
    hemisphere: { sky: number; ground: number; intensity: number };
    sun: { color: number; intensity: number; position: [number, number, number] };
    sunTarget?: [number, number, number];
    fill: { color: number; intensity: number; position: [number, number, number] };
    exposure: number;
    /** scene.environmentIntensity from the source map (Y2 0.57, island 0.48). */
    envIntensity?: number;
    pixelRatioCap?: number;
    shadowType?: "pcf" | "soft";
    shadowExtent?: number;
    shadowFar?: number;
    /**
     * Outdoor sky dome + ocean disc (island): gradient stops top→bottom,
     * shown in third-person view, hidden in god view — exactly like the
     * source walkthrough's skyGroup.
     */
    sky?: { stops: [string, string, string, string]; ocean?: boolean; oceanY?: number };
  };
  godView: {
    target: [number, number];
    /** Legacy look target; fitted overview centres the selected world bounds. */
    targetY?: number;
    yaw: number;
    elevation: number;
    /** Landscape framing distance; portrait scales up to fit the width. */
    dist?: number;
  };
}
