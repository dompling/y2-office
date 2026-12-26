// Y2 事务所 — the owner's redesigned two-storey office, as a map plugin.
// Building GLB supplied by the owner (2026-12-24): a two-level studio
// (1F 前厅/工位/咖啡/会客， 2F 圆桌评审/老板间/展墙/任务板/传送门，
// 20-tread stair east side). Stations/colliders/zones below are read off
// the model's own furniture placement and the walkthrough data that
// shipped with it; the engine (OfficeScene.tsx) does the rest.
//
// Model credit (in the GLB itself): "Open-Plan Office Floor" by
// vinish.dev, CC BY 4.0 — selected meshes rearranged into two storeys,
// architectural envelope/stair/prints added; PBR materials and panorama
// from Poly Haven / ambientCG (CC0).
import type { MapInteractionMeshHit,MapStation, OfficeMapPlugin } from "./types";
import modelUrl from "../assets/y2-office.glb.gz";
import { glbResource, MiB } from "../plugins/types";
import type { FurnitureVolume } from "../engine/mapFurniture";
const rounded=(min:FurnitureVolume["min"],max:FurnitureVolume["max"],round:number,rake?:number):FurnitureVolume=>({min,max,round,rake});

const PI = Math.PI;
// GLTFLoader sanitized source node names; positions match the authored
// individual chair roots, or measured components inside combined meshes.
const chairHit=(ancestorPrefix:string,x:number,z:number,floor=0,r=.64):MapInteractionMeshHit=>({
  ancestorPrefix,bounds:[x-r,floor*3.8,z-r,x+r,floor*3.8+1.45,z+r],
});
const stoolHit=(x:number):MapInteractionMeshHit=>({
  ancestorPrefix:"custom_F06__warm_linen",material:"F06 / warm linen",
  bounds:[x-.29,.72,-2.10,x+.29,1.28,-1.54],
});

const st = (
  id: string,
  floor: number,
  x: number,
  z: number,
  yaw: number,
  action: MapStation["action"],
  zone: string,
  seatLift?: number,
): MapStation => ({ id, floor, x, z, yaw, action, zone, seatLift });

export const y2OfficeMap: OfficeMapPlugin = {
  id: "y2-office",
  name: "Y2 事务所",
  subtitle: "双层办公室 · 老板视角",
  description:
    "一楼前厅、共享工位、松间咖啡和沙发会客；二楼圆桌评审、老板间、展墙、任务板和传送门，东侧楼梯连通两层。",
  background:
    "Y2 事务所，主人亲手重新设计的双层办公室。一楼是前厅、共享工位、松间咖啡吧（吧台上有唱片机）和沙发会客厅；二楼是圆桌评审区、老板间、展墙、任务板和传送门，东侧 20 级楼梯连通两层。团队在这里上班：发任务先围圆桌开会讨论、限时 10 分钟，老板安静定结论后认领开发交汇报。主人正控制老板安静在办公室里走动，走到谁面前就当面说话，聊工作、进度、装修都合场景。",
  credits: [
    {
      label: "底模 Open-Plan Office Floor · vinish.dev (CC BY 4.0)",
      url: "https://vinish.dev/free-3d-models/work-interior-scenes/open-plan-office-floor",
    },
    { label: "许可 CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" },
    { label: "材质与全景 Poly Haven / ambientCG (CC0)" },
    { label: "人物 Mint 猫耳 Chibi (CC0)，大宝绑骨" },
  ],
  modelAsset: glbResource("map/y2-office/building", modelUrl, 8*MiB, 20*MiB),
  schemaVersion:1,engineVersion:1,coordinates:"metre-y-up-forward-z",
  requiredCapabilities:["building","physics","navigation","hotspots","two-floor"],
  nodeGroups:[
    {id:"ground",pathPrefix:"01_GROUND",label:"一楼",required:true},
    {id:"upper",pathPrefix:"02_UPPER",label:"二楼",required:true},
    {id:"stairs",pathPrefix:"04_STAIR",label:"楼梯",required:true},
    {id:"workstations",pathPrefix:"01.1 / shared bench",label:"共享工位",required:true},
    {id:"coffee",pathPrefix:"01.2 / barista counter",label:"咖啡吧",required:true},
    {id:"lounge",pathPrefix:"01.3 / lounge and arrivals",label:"会客",required:true},
    {id:"library",pathPrefix:"01.4 / studio shelf",label:"一楼书架",required:true},
    {id:"meeting",pathPrefix:"02.1 / round review room",label:"评审桌",required:true},
    {id:"boss",pathPrefix:"02.2 / director suite",label:"老板间",required:true},
    {id:"gallery",pathPrefix:"02.3 / gallery and workboard",label:"展墙任务板",required:true},
    {id:"portal",pathPrefix:"02.4 / portal and library",label:"传送门书架",required:true},
  ],
  // Exact source geometry/material instances only; exclude room cutaways,
  // camera blockers and transparent/animated parts at runtime.
  staticBatchGroupIds:["workstations","meeting"],
  officeDisplays:{material:"Custom / studio screens",expectedCount:7},
  taskBoards:[
    {floor:0,meshName:"custom_Sign__Ground",material:"Sign / Ground"},
    {floor:1,meshName:"custom_Board__studio_tasks",material:"Board / studio tasks"},
  ],
  sceneObjects: [
    { kind: "task-badge", floor: 1, x: 2.95, y: 2.55, z: 0.64 },
    { kind: "record-player", floor: 0, x: 4.72, y: 1.0, z: -2.75, yaw: 0.35 },
  ],
  floors: 2,
  floorHeight: 3.8,
  bodyRadius: 0.2,
  wallClearance:.46,
  cameraOcclusion:{
    nodeNameIncludes:["Envelope","04_STAIR"],materialNameIncludes:["F11 / interior safety glass"],clearance:.12,
    // The east stair opening exposed a real 0.20m band between the
    // otherwise solid wall ending at y3.60 and the upper wall at y3.80.
    // Overlap 1cm each side; keep legitimate north/west windows intact.
    seals:[{id:"east-stair-wall-seam",x:7.93,y:3.70,z:.75,width:.20,height:.22,depth:7.86,materialPrefix:"F01 / Travertine cream microcement"}],
    stairCamera:{inset:.18,maxSideYaw:.55},
  },
  navRadius: 0.27,
  bounds: { x0: -7.76, x1: 7.76, z0: -6.5, z1: 6.5 },
  // Boss opens in the lobby facing into the room, third-person camera
  // behind her; take control with a ground click / optional WASD, or leave her be and
  // she patrols on her own.
  spawn: st("boss-entry", 0, 0.1, 4.3, PI, "stand", "lobby"),
  stations: {
    bossSeat: st("boss-seat", 1, -4.82, 4.34, PI, "type", "boss"),
    bossBoard: st("boss-board", 1, 1.36, 1.75, 0.25, "stand", "board"),
    // Six bench desks (three benches, back to back). Assignment order
    // spreads the four desk members across both rows.
    desks: [
      st("desk-seat-0", 0, -3.09, -1.16, PI, "type", "work"),
      st("desk-seat-1", 0, -4.82, -1.16, PI, "type", "work"),
      st("desk-seat-2", 0, -6.55, -1.16, PI, "type", "work"),
      st("desk-seat-3", 0, -3.09, -3.54, 0, "type", "work"),
      st("desk-seat-4", 0, -4.82, -3.54, 0, "type", "work"),
      st("desk-seat-5", 0, -6.55, -3.54, 0, "type", "work"),
    ],
    // Five conference chairs around the round table + one standing spot.
    meet: [
      st("meet-0", 1, -4.43, -1.86, -2.79, "meet", "meeting"),
      st("meet-1", 1, -3.46, -3.29, -1.54, "meet", "meeting"),
      st("meet-2", 1, -4.53, -4.65, -0.28, "meet", "meeting"),
      st("meet-3", 1, -6.15, -4.06, 0.98, "meet", "meeting"),
      st("meet-4", 1, -6.09, -2.33, 2.24, "meet", "meeting"),
      st("meet-5", 1, -3.25, -2.05, -2.2, "stand", "meeting"),
    ],
    sofa: [
      // The original Lounge_Set_107 contains two actual armchairs, not
      // a continuous three-seat sofa. Cushion top measured at y=.553m;
      // SitDown's pelvis-weighted support surface is .200m at scale .78.
      // At the measured front support point the short chibi shins no
      // longer pass through the upholstery. The access points lie just
      // outside the actual front/side footprint and coffee table.
      {...st("sofa-0", 0, -4.86+Math.sin(.42)*.37, 1.88+Math.cos(.42)*.37, .42, "rest", "lounge", .34),restPose:"sit",seatForward:0,seatApproach:[-3.88,2.30],tailLift:35*PI/180},
      {...st("sofa-1", 0, -4.86+Math.sin(.42)*.37, 4.18-Math.cos(.42)*.37, PI-.42, "rest", "lounge", .34),restPose:"sit",seatForward:0,seatApproach:[-3.88,3.76],tailLift:35*PI/180},
    ],
    coffeeStools: [
      st("coffee-stool-0", 0, 2.25, -1.82, PI, "sip", "coffee", 0.4),
      st("coffee-stool-1", 0, 4.65, -1.82, PI, "sip", "coffee", 0.4),
    ],
    coffeeBack: st("coffee-back", 0, 3.4, -4.15, 0, "sip", "coffee"),
    designSeat: st("design-seat", 1, 2.6, -3.46, -PI / 2, "type", "gallery", 0.27),
    wander: [
      st("lobby-stand", 0, -1.35, 2.1, -0.7, "stand", "lobby"),
      st("centre-stand", 0, 1.85, 1.15, -2.4, "stand", "lobby"),
      st("work-stand", 0, -1.55, -2.35, -PI / 2, "stand", "work"),
      st("coffee-front", 0, 3.45, -1.05, PI, "stand", "coffee"),
      st("lounge-chair", 0, -2.55, 3.55, -2.2, "stand", "lounge"),
      st("stair-bottom", 0, 6.35, 5.35, PI, "stand", "stair"),
      st("gallery-stand", 1, 2.3, -4.8, PI, "stand", "gallery"),
      st("gallery-chair", 1, 0.7, -3.41, PI / 2, "rest", "gallery", 0.27),
      st("board-stand", 1, 0.35, 1.75, PI, "stand", "board"),
      st("portal-stand", 1, 0.66, 5.15, 0, "stand", "portal"),
      st("boss-lounge-0", 1, -5.95, 1.92, PI / 2, "rest", "boss", 0.27),
      st("boss-lounge-1", 1, -4.15, 1.86, PI / 2, "rest", "boss", 0.27),
      st("boss-stand", 1, -4.9, 5.35, PI, "stand", "boss"),
      st("meeting-stand", 1, -2.75, -0.85, -2.6, "stand", "meeting"),
      st("stair-top", 1, 6.35, -3.95, 0.4, "stand", "stair"),
      st("lift-stand", 0, 4.15, 5.3, 0, "stand", "lobby"),
    ],
  },
  // Footprints from the walkthrough data that shipped with the model,
  // plus cabinets/plants read off the GLB node placement.
  colliders: [
    // 1F work benches (seat: members sit in them)
    { floor: 0, x0: -7.32, z0: -3.955, x1: -5.78, z1: -0.745, seat: true, label: "bench" },
    { floor: 0, x0: -5.59, z0: -3.955, x1: -4.05, z1: -0.745, seat: true, label: "bench" },
    { floor: 0, x0: -3.86, z0: -3.955, x1: -2.32, z1: -0.745, seat: true, label: "bench" },
    { floor: 0, x0: -7.49, z0: -6.27, x1: -6.81, z1: -5.55, label: "planter" },
    { floor: 0, x0: -2.72, z0: -6.27, x1: -2.04, z1: -5.55, label: "planter" },
    { floor: 0, x0: -7.85, z0: -6.15, x1: -5.95, z1: -5.45, label: "filing cabinets" },
    { floor: 0, x0: -5.45, z0: 1.19, x1: -4.20, z1: 2.37, seat: true, label: "lounge chair north" },
    { floor: 0, x0: -5.45, z0: 3.70, x1: -4.20, z1: 4.87, seat: true, label: "lounge chair south" },
    { floor: 0, x0: -7.75, z0: 0.14, x1: -5.05, z1: 0.34, label: "screen" },
    { floor: 0, x0: 0.575, z0: -6.47, x1: 6.445, z1: -5.51, label: "kitchen counter" },
    { floor: 0, x0: 1.57, z0: -3.21, x1: 5.27, z1: -2.29, label: "cafe island" },
    { floor: 0, x0: 1.99, z0: -2.08, x1: 2.51, z1: -1.56, seat: true, label: "stool" },
    { floor: 0, x0: 4.39, z0: -2.08, x1: 4.91, z1: -1.56, seat: true, label: "stool" },
    { floor: 0, x0: -3.445, z0: 5.955, x1: -1.595, z1: 6.445, label: "library shelf" },
    // 2F glass partitions (door gaps left open between segments)
    { floor: 1, x0: -7.81, z0: 0.17, x1: -3.39, z1: 0.27, clearance:.42, label: "glass wall" },
    { floor: 1, x0: -2.15, z0: -6.3, x1: -2.05, z1: -3.46, clearance:.42, label: "glass wall" },
    { floor: 1, x0: -2.15, z0: -1.82, x1: -2.05, z1: -0.26, clearance:.42, label: "glass wall" },
    { floor: 1, x0: -2.21, z0: 3.16, x1: -2.11, z1: 6.54, clearance:.42, label: "glass wall" },
    { floor: 1, x0: -2.21, z0: 0.545, x1: -2.11, z1: 1.695, clearance:.42, label: "glass wall" },
    { floor: 1, x0: -6.645, z0: -4.955, x1: -3.215, z1: -1.525, seat: true, label: "meeting table+chairs" },
    { floor: 1, x0: -7.705, z0: 6.23, x1: -4.915, z1: 6.43, label: "screen" },
    { floor: 1, x0: -6.445, z0: 1.55, x1: -3.455, z1: 4.53, seat: true, label: "director seating" },
    { floor: 1, x0: -4.6, z0: 5.55, x1: -3.15, z1: 6.45, label: "credenza" },
    { floor: 1, x0: -0.45, z0: -6.325, x1: 5.05, z1: -5.575, label: "gallery ledge" },
    { floor: 1, x0: -0.12, z0: 0.34, x1: 2.84, z1: 0.94, label: "task board" },
    { floor: 1, x0: -0.98, z0: 6.09, x1: 2.3, z1: 6.53, label: "portal frame" },
    { floor: 1, x0: -1.58, z0: 5.9, x1: -0.38, z1: 6.5, label: "library shelf" },
    { floor: 1, x0: 0.26, z0: -4.13, x1: 3.04, z1: -2.97, seat: true, label: "gallery chairs" },
    { floor: 1, x0: -6.6, z0: -6.05, x1: -5.2, z1: -5.5, label: "video display" },
  ],
  circles: [
    { floor: 0, x: -4.77, z: 3.03, r: .56, label: "lounge marble table" },
    { floor: 0, x: -6.91, z: 4.89, r: 0.38, label: "plant" },
    { floor: 0, x: -2.4, z: 4.64, r: 0.34, label: "plant" },
    { floor: 1, x: 4.86, z: -5.7, r: 0.36, label: "plant" },
    { floor: 1, x: 3.14, z: 0.67, r: 0.3, label: "snake plant" },
    { floor: 1, x: -6.96, z: -5.79, r: 0.36, label: "plant" },
    { floor: 1, x: -6.78, z: 5.37, r: 0.38, label: "plant" },
  ],
  stair: { x0: 5.74, x1: 7.64, centerX: 6.69, zBottom: 4.55, zTop: -3.06, treads:20,railClearance:.60,tailLift:65*PI/180,pickTreads:{group:"stairs",materialPrefixes:["F07 /","F18 /"]} },
  sceneActivities: { lobby:"greet", work:"point", coffee:"sip", lounge:"chat", stair:"greet", meeting:"chat", boss:"chat", gallery:"photo", board:"point", portal:"greet" },
  zones: [
    { id: "lobby", name: "前厅", floor: 0, point: [0.1, 4.3], look: [-2.84, -2.56], ring: true },
    { id: "work", name: "工位", floor: 0, point: [-1.55, -2.35], look: [-5.35, -3.64], ring: true },
    { id: "coffee", name: "咖啡吧 · 唱片机", floor: 0, point: [3.45, -1.05], look: [3.7, -3.7], ring: true },
    { id: "lounge", name: "会客厅", floor: 0, point: [-1.9, 3.1], look: [-5.38, 3.44], ring: true },
    { id: "stair", name: "楼梯", floor: 0, point: [5.2, 5.2], look: [6.68, -0.65], ring: true },
    { id: "meeting", name: "圆桌评审", floor: 1, point: [-2.75, -0.85], look: [-5.13, -3.76], ring: true },
    { id: "boss", name: "老板间", floor: 1, point: [-1.35, 2.4], look: [-5.32, 3.91], ring: true },
    { id: "gallery", name: "展墙", floor: 1, point: [3.6, -2.2], look: [1.93, -6.29], ring: true },
    { id: "board", name: "任务板", floor: 1, point: [1.36, 2.6], look: [1.28, 0.64], ring: true },
    { id: "portal", name: "传送门", floor: 1, point: [0.66, 4.6], look: [0.54, 6.3], ring: true },
  ],
  hotspots: [
    { id: "tasks", floor: 0, x: -4.73, y: 2.06, z: -6.35, w: 4.22, h: 1.53, d: .22 },
    { id: "tasks", floor: 1, x: 1.36, y: 1.35, z: 0.64, w: 3.1, h: 2.0, d: 0.8 },
    { id: "announcements", floor: 1, x: 2.3, y: 1.6, z: -6.05, w: 5.4, h: 2.4, d: 0.7 },
    { id: "meeting", floor: 1, x: -4.93, y: 0.75, z: -3.24, w: 2.3, h: 1.1, d: 2.3 },
    { id: "boss", floor: 1, x: -4.91, y: 0.8, z: 3.31, w: 2.7, h: 1.2, d: 1.3 },
    { id: "coffee", floor: 0, x: 2.9, y: 0.95, z: -2.75, w: 2.6, h: 1.3, d: 1.1 },
    { id: "music", floor: 0, x: 4.72, y: 1.12, z: -2.75, w: 0.95, h: 0.85, d: 1.0 },
    { id: "sofa", floor: 0, x: -4.77, y: 0.55, z: 3.03, w: 3.6, h: 1.1, d: 3.7 },
    { id: "portal", floor: 1, x: 0.66, y: 1.35, z: 6.3, w: 3.3, h: 2.7, d: 0.7 },
    // Desk monitors open that member's drawer (desk:<index>).
    { id: "desk:0", floor: 0, x: -3.09, y: 0.95, z: -1.93, w: 1.3, h: 1.1, d: 0.9 },
    { id: "desk:1", floor: 0, x: -4.82, y: 0.95, z: -1.93, w: 1.3, h: 1.1, d: 0.9 },
    { id: "desk:2", floor: 0, x: -6.55, y: 0.95, z: -1.93, w: 1.3, h: 1.1, d: 0.9 },
    { id: "desk:3", floor: 0, x: -3.09, y: 0.95, z: -2.77, w: 1.3, h: 1.1, d: 0.9 },
    { id: "desk:4", floor: 0, x: -4.82, y: 0.95, z: -2.77, w: 1.3, h: 1.1, d: 0.9 },
    { id: "desk:5", floor: 0, x: -6.55, y: 0.95, z: -2.77, w: 1.3, h: 1.1, d: 0.9 },
  ],
  interactionStations:[
    // Real espresso machine is on the island top at x3.9/z−2.6.
    // Stand in the clear aisle between both stools to collect a cup.
    {...st("coffee-machine-pickup",0,3.9,-1.05,PI,"stand","coffee"),coffeePickup:true},
  ],
  interactions:[
    ...[[-3.09,-1.16],[-4.82,-1.16],[-6.55,-1.16],[-3.09,-3.54],[-4.82,-3.54],[-6.55,-3.54]].map(([x,z],i)=>({
      stationId:`desk-seat-${i}`,label:"坐下办公",kind:"work" as const,meshHits:[chairHit("Source__Office_Chair_12",x!,z!)]})),
    ...[[-4.43,-1.86],[-3.46,-3.29],[-4.53,-4.65],[-6.15,-4.06],[-6.09,-2.33]].map(([x,z],i)=>({
      stationId:`meet-${i}`,label:"坐下开会",kind:"sit" as const,meshHits:[chairHit("Source__Conference_Chair_69",x!,z!,1)]})),
    {stationId:"sofa-0",label:"坐下休息",kind:"rest",markerHeight:1.02,meshHits:[{ancestorPrefix:"Source__Lounge_Set_107",material:"RL_Velvet_Green",bounds:[-5.48,0,1.15,-4.16,1.45,2.41]}]},
    {stationId:"sofa-1",label:"坐下休息",kind:"rest",markerHeight:1.02,meshHits:[{ancestorPrefix:"Source__Lounge_Set_107",material:"RL_Velvet_Green",bounds:[-5.48,0,3.66,-4.16,1.45,4.91]}]},
    {stationId:"boss-seat",label:"坐下办公",kind:"work",meshHits:[chairHit("Source__Conference_Chair_69",-4.82,4.34,1)]},
    {stationId:"coffee-stool-0",label:"坐下休息",kind:"coffee",meshHits:[stoolHit(2.25)]},
    {stationId:"coffee-stool-1",label:"坐下休息",kind:"coffee",meshHits:[stoolHit(4.65)]},
    {stationId:"design-seat",label:"坐下办公",kind:"work",meshHits:[chairHit("Source__Lounge_Chair_102",2.6,-3.46,1)]},
    {stationId:"coffee-machine-pickup",label:"取咖啡",kind:"coffee",markerHeight:.95,meshHits:[
      {ancestorPrefix:"custom_F09__charcoal_frames",material:"F09 / charcoal frames",bounds:[3.565,1.015,-3.01,4.235,1.52,-2.37]},
      {ancestorPrefix:"custom_F10__champagne_brass",material:"F10 / champagne brass",bounds:[3.56,1.30,-2.95,4.24,1.485,-2.465]},
      {ancestorPrefix:"custom_F06__warm_linen",material:"F06 / warm linen",bounds:[3.62,1.09,-2.605,4.18,1.27,-2.55]},
    ]},
  ],
  godHidePatterns: ["Envelope", "OUTSIDE"],
  godKeepMaterialIncludes: "F02",
  floorGroupPatterns: ["01_GROUND", "02_UPPER"],
  // Pale ash / ivory / dusty slate-blue / muted coral, applied only to
  // this office's original PBR building materials. Preserve the image textures,
  // signage lettering and glass/foliage alpha; natural foliage stays green.
  artDirection:{
    id:"y2-light-oak-studio-v3",
    hudPalette:{
      button:"#405875",hover:"#506e91",panel:"#354a64",
      active:"#e5b19e",activeInk:"#3a2825",focus:"#f4caaf",
      ink:"#31455d",notice:"#e7eaf0",link:"#365c88",
    },
    furniture:{
      // Exact source-local bounds from the bundled GLB. The rounded meshes
      // have the same extents, same anchors and same original material UV use.
      rules:[
        {ancestor:"Desk_10",material:"Worktop_Oak",count:6,vertices:24,volumes:[
          rounded([-.7,.71,-.35],[.7,.74,.35],.10)]},
        {ancestor:"Desk_10",material:"Frame_Black",count:6,vertices:168,volumes:[
          rounded([-.67,0,-.32],[-.63,.71,-.28],.14),
          rounded([-.67,0,.28],[-.63,.71,.32],.14),
          rounded([-.67,.02,-.28],[-.63,.06,.28],.13),
          rounded([.63,0,-.32],[.67,.71,-.28],.14),
          rounded([.63,0,.28],[.67,.71,.32],.14),
          rounded([.63,.02,-.28],[.67,.06,.28],.13),
          rounded([-.63,.34,-.31],[.63,.71,-.29],.09)]},
        {ancestor:"Monitor_11",material:"Frame_Black",count:7,vertices:120,color:0xc5d3dc,volumes:[
          rounded([-.11,0,-.16],[.11,.012,-.02],.22),
          rounded([-.025,.012,-.12],[.025,.12,-.08],.20),
          rounded([-.28,.1,-.10],[.28,.4248,-.07],.09),
          rounded([-.22,0,.03],[.22,.018,.17],.15),
          rounded([.27,0,.06],[.33,.02,.15],.32)]},
        {ancestor:"Keycaps & notepad",material:"F09 / charcoal frames",count:7,vertices:24,color:0xe3ded2,volumes:[
          rounded([-.165,.0005,-.0575],[.165,.0155,.0575],.14)]},
        {ancestor:"Office_Chair_12",material:"FU_Fabric_Charcoal",count:6,vertices:693,volumes:[
          rounded([-.246,.44625,-.246],[.246,.5378,.246],.24),
          rounded([-.247056,.5904,-.428872],[.247056,1.146848,-.2431],.25,-.55)]},
        {ancestor:"Conference_Chair_69",material:"MR_Fabric_Grey",count:6,vertices:216,volumes:[
          rounded([-.25,.465,-.23],[.25,.53,.25],.22)]},
        {ancestor:"Conference_Chair_69",material:"MR_Mesh_Black",count:6,vertices:96,volumes:[
          rounded([-.22,.609457,-.382828],[.22,1.118743,-.269444],.26,-.55)]},
      ],
      taskTv:{material:"Board / studio tasks",color:0x35495e,ledColor:0xc2e0ff,
        body:rounded([-.045,1.045,.700],[2.765,2.175,.764],.06),
        led:rounded([2.535,1.075,.764],[2.58,1.091,.770],.28)},
    },
    materials:[
      {prefix:"F01 /",gain:[1.16,1.17,1.2],roughness:.95,mapTone:{lift:.25,desaturate:.46,wash:.025}},
      {prefix:"F02 /",roughness:.88,roughnessLift:.50,mapTone:{lift:1,desaturate:.42,wash:.08}},
      {prefix:"F03 /",gain:[1.15,1.13,1.1],roughness:.58,metalness:.05},
      {prefix:"F04 /",color:0x7095b6,roughness:.76,metalness:0},
      {prefix:"F05 /",color:0xbbc9d7,roughness:.88},
      {prefix:"F06 /",color:0xf3dfc1,roughness:.84},
      {prefix:"F07 /",roughness:.88,roughnessLift:.35,mapTone:{lift:1,desaturate:.38,wash:.07}},
      {prefix:"F08 /",color:0xe3ceb0,roughness:.76},
      {prefix:"F09 /",color:0x6e7c8d,roughness:.69,metalness:.12},
      {prefix:"F10 /",color:0xdcb47b,roughness:.58,metalness:.24},
      {prefix:"F12 /",color:0xffebc5,roughness:.58},
      {prefix:"F13 /",color:0x9cbdd6,roughness:.87},
      {prefix:"F14 /",color:0xd79a88,roughness:.85},
      {prefix:"F15 /",gain:[1.08,1.05,1.02],roughness:.98},
      {prefix:"F16 /",color:0xdcbdb0,roughness:.94},
      {prefix:"F17 /",color:0xe5b49f,roughness:.84},
      {prefix:"F18 /",color:0xebd6b9,roughness:.82},
      {prefix:"F19 /",color:0xfffaf0,roughness:.88},
      {prefix:"Wall_Core",color:0xfff8ed,roughness:.9},
      {prefix:"Frame_Black",color:0x8596a7,roughness:.68,metalness:.16},
      {prefix:"Worktop_Stone",gain:[1.15,1.15,1.16],roughness:.76,metalness:0,mapTone:{lift:.65,desaturate:.45,wash:.025},roughnessLift:.4},
      {prefix:"Worktop_Oak",mapTone:{lift:1,desaturate:.3,wash:.16,neutralBase:true},roughness:.8,roughnessLift:.40},
      {prefix:"Unit_White",color:0xf2eee6,roughness:.73},
      {prefix:"FU_Fabric_Charcoal",gain:[1.35,.66,1.5],mapTone:{lift:1,desaturate:.18,wash:.10},roughness:.94},
      {prefix:"MR_Fabric_Grey",gain:[1.12,.70,1.5],mapTone:{lift:.85,desaturate:.22,wash:.10},roughness:.94},
      {prefix:"MR_Walnut",mapTone:{lift:1,desaturate:.42,wash:.16,neutralBase:true},roughness:.82,roughnessLift:.40},
      {prefix:"MR_Steel_Black",color:0x4e6173,roughness:.7,metalness:.1},
      {prefix:"MR_Steel_Grey",color:0x8495a5,roughness:.65,metalness:.18},
      {prefix:"AR_Oak",mapTone:{lift:.9,desaturate:.34,wash:.065},roughness:.82,roughnessLift:.35},
      {prefix:"FU_Plastic_Black",color:0x455362,roughness:.78},
      {prefix:"MR_Oak",mapTone:{lift:.9,desaturate:.32,wash:.065},roughness:.82,roughnessLift:.35},
      {prefix:"RL_Velvet_Green",color:0xdda99a,roughness:.91},
      {prefix:"RL_Rug_Border",color:0xaa8d83,roughness:1},
      {prefix:"RL_Rug",color:0xe6ccbc,roughness:1},
      {prefix:"RL_Walnut",mapTone:{lift:1,desaturate:.4,wash:.12},roughness:.84,roughnessLift:.35},
      {prefix:"RL_Marble",gain:[1.05,1.04,1.03],roughness:.32},
      {prefix:"RL_Brass",color:0xdfb36a,roughness:.24,metalness:.92},
      {prefix:"AR_Linen_Sage",gain:[1.13,.82,1.48],roughness:.95},
      {prefix:"Handle_Steel",color:0xc3d0d1,roughness:.26,metalness:.88},
      {prefix:"FU_Chrome",color:0xcbd5d6,roughness:.18,metalness:.94},
      {prefix:"MR_Chrome",color:0xcbd5d6,roughness:.18,metalness:.94},
      {prefix:"OE_Chrome",color:0xcbd5d6,roughness:.18,metalness:.94},
      {prefix:"KT_Steel_Polished",color:0xc3d0d1,roughness:.16,metalness:.94},
      {prefix:"OE_Folder_Green",color:0x829bb7,roughness:.82},
      // Shift dark green printed plaques toward blue-gray while retaining
      // the baked lettering and the actual texture pixels unchanged.
      {prefix:"Sign / Ground",gain:[1.10,.63,1.40],roughness:.78},
      {prefix:"lettering ",gain:[1.10,.63,1.40],roughness:.78},
    ],
  },
  // Warm cream studio lighting and almond backdrop, separate from the
  // island and station. No extra shadow pass or texture download.
  environment: {
    background: 0xeee8df,
    fog: 0xeee8df,
    fogDensity: 0,
    hemisphere: { sky: 0xfffaf4, ground: 0xd8d2c8, intensity: 0.85 },
    sun: { color: 0xfff6e5, intensity: 2.10, position: [-13, 10, -6] },
    sunTarget: [-0.4, 0, -1.0],
    fill: { color: 0xe6f0ff, intensity: 0.42, position: [6, 6, 7] },
    exposure: 1.02,
    envIntensity: 0.85,
    pixelRatioCap: 1.4,
    shadowType: "soft",
    shadowExtent: 12,
    shadowFar: 48,
  },
  // Oblique dollhouse view, rather than the former near-horizontal
  // section camera. The runtime fits the room's world bounds.
  godView: { target: [-0.2, 0], targetY: 3.8, yaw: 0.687, elevation: 0.56, dist: 25 },
};
