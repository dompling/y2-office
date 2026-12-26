// 晴屿度假岛 map plugin — data transcribed exactly from the supplied
// walkthrough HTML (___________-_________1_gewi.html): meta.stations
// (p/target), colliderRects, colliderCircles, walkArea, bounds and
// lighting are the HTML's own values; the GLB is its embedded payload
// (textures downscaled to <=512px, shipped pre-gzipped).
//
// Adaptation notes (2026-12-24, owner: 度假村没有适配好): the HTML's
// station `p` points are first-person camera eyes, not places a
// person can stand — 灯塔望景's eye sits inside a collider rect, and
// reusing the same point for desk/meet/sofa/coffee/wander stacked
// people on top of each other. People stations below are therefore
// distinct walkable spots at/near each HTML station (verified free
// under the HTML's own safe() radius 0.18), discussions gather in a
// ring on the beach, and hotspots are separate landmark boxes
// instead of four identical boxes on the teahouse. The model's
// "09 / optional backdrop" cream surface and the procedural sky/ocean
// show in third-person only, hidden in god view, like the HTML's
// panorama + skyGroup.
import type { OfficeMapPlugin } from "./types";
import { islandLoungerInteractions,islandLoungerStations } from "./islandLoungers";
import islandUrl from "../assets/qingyu-island.glb.gz";
import { glbResource, MiB } from "../plugins/types";

const baseMeshes=["Surface__darkwood"] as const;
const plankMeshes=["Surface__cedar","Surface__earth","Surface__Small_aged_brass_fixings"] as const;

export const qingyuIslandMap: OfficeMapPlugin = {
  id: "qingyu-island",
  name: "晴屿度假岛",
  subtitle: "MELLOW ISLE · 海岛度假地图",
  description:
    "主人上传的海岛地图：晴屿入口、茶屋、日光沙滩、椰林吊床、海风码头、沙滩游戏、椰林花径、灯塔望景、浅滩小蟹。第三人称在岛上走动（步行区和碰撞按原地图），不控制时自由活动；上帝视角俯瞰全岛，走到员工面前照样能对话。底部头像展开后点谁，就切到谁的视角并操作谁。",
  background:
    "晴屿度假岛（MELLOW ISLE），团队出门度假的海岛地图：晴屿入口、晴屿茶屋（茅草屋和果汁亭、木平台）、日光沙滩（遮阳伞、躺椅）、椰林吊床、海风码头（木栈道、帆船、灯笼）、沙滩游戏（冲浪板架与沙堡）、椰林花径、灯塔望景（离岸迷你灯塔是远景地标，不用下水）、浅滩小蟹。大家不在工位上，是在岛上休闲活动；主人正控制其中一位角色在岛上散步，走到谁面前当面聊天，语气可以放松、聊海岛和度假，但手头真有任务时也要如实汇报进度。开会讨论时大家在沙滩上围成一圈。",
  credits: [
    { label: "Tropical Island / Beach Boardwalk · vinish.dev (CC BY 4.0)", url: "https://vinish.dev/free-3d-models/adventure-game-worlds/tropical-island" },
    { label: "Beach Boardwalk · vinish.dev", url: "https://vinish.dev/free-3d-models/town-and-suburb-scenes/beach-boardwalk" },
    { label: "Tropical Island and Palm Trees · 3DAssets.dev (CC0)", url: "https://3dassets.dev/packs/tropical-island-ecology" },
    { label: "Mint CC0 models", url: "https://mint.gg/free-3d-models/" },
    { label: "CC BY 4.0 licence", url: "https://creativecommons.org/licenses/by/4.0/" },
  ],
  modelAsset: glbResource("map/qingyu-island/building", islandUrl, 8*MiB, 20*MiB),
  schemaVersion:1,engineVersion:1,coordinates:"metre-y-up-forward-z",
  requiredCapabilities:["building","physics","navigation","hotspots"],
  nodeGroups:[
    {id:"beach",pathPrefix:"01 / base surface",label:"海滩",required:true},
    {id:"cafe",pathPrefix:"Mellow cafe",label:"茶屋",required:true},
    {id:"sunny",pathPrefix:"Sunny lounge",label:"日光沙滩",required:true},
    {id:"hammock",pathPrefix:"Hammock terrace",label:"吊床",required:true},
    {id:"pier",pathPrefix:"Pier & canoe",label:"码头",required:true},
    {id:"lighthouse",pathPrefix:"Lighthouse islet",label:"灯塔",required:true},
    {id:"sand",pathPrefix:"Sand games",label:"游戏区",required:true},
    {id:"grove",pathPrefix:"Palm grove",label:"椰林与花径",required:true},
  ],
  // Only the authored decorative ecology subtree: no loungers, cafe,
  // pier, landmarks or collision/station metadata are replaced. Keep
  // matching meshes within spatial cells to limit union bounds.
  staticBatchGroupIds:["grove"],
  staticBatchCellMeters:8,
  sceneObjects: [],
  interactionStations:islandLoungerStations,
  interactions:islandLoungerInteractions,
  modelYOffset: -0.17,
  walkArea: { radius: 7.0, dock: [-1.3, 3.5, 0.85, 9.1] },
  // Exact authored primary surfaces from the shipped GLB, after -.17m
  // model offset. Darkwood supports .118m; 100 cedar/earth planks at
  // .1915m form seven groups with 13mm seams (shoe spans the seam).
  // Where top planks end, the exposed lower apron is a separate level.
  // No water, rail, fixing or scenery becomes a walkable point.
  walkSupport: [
    {sourceName:"Walkway__boardwalk",x0:-5.05,x1:-2.75,z0:-4.625,z1:4.625,y:.118,sourceMeshPrefixes:baseMeshes},
    {sourceName:"Walkway__boardwalk",x0:-2.725,x1:2.925,z0:-4.675,z1:-2.525,y:.118,sourceMeshPrefixes:baseMeshes},
    {sourceName:"Walkway__boardwalk",x0:-3.175,x1:2.875,z0:1.91,z1:3.99,y:.118,sourceMeshPrefixes:baseMeshes},
    {sourceName:"Pier_&_canoe",x0:-1.3,x1:.8,z0:3.525,z1:9.075,y:.118,sourceMeshPrefixes:baseMeshes},
    {sourceName:"Pier_&_canoe",x0:-1.93,x1:1.43,z0:8.35,z1:9.35,y:.118,sourceMeshPrefixes:baseMeshes},
    {sourceName:"Mellow_cafe__sculpted_cottage",x0:-7.35,x1:-1.85,z0:-5.975,z1:-1.325,y:.118,sourceMeshPrefixes:baseMeshes},
    {sourceName:"Hammock_terrace",x0:-7.59,x1:-3.11,z0:2.45,z1:4.85,y:.118,sourceMeshPrefixes:baseMeshes},
    {sourceName:"Walkway__boardwalk",x0:-5.03,x1:-2.77,z0:-4.619,z1:4.643,y:.1915,sourceMeshPrefixes:plankMeshes},
    {sourceName:"Walkway__boardwalk",x0:-2.705,x1:2.905,z0:-4.669,z1:-2.562,y:.1915,sourceMeshPrefixes:plankMeshes},
    {sourceName:"Walkway__boardwalk",x0:-3.155,x1:2.855,z0:1.916,z1:3.758,y:.1915,sourceMeshPrefixes:plankMeshes},
    {sourceName:"Pier_&_canoe",x0:-1.28,x1:.78,z0:3.531,z1:9.083,y:.1915,sourceMeshPrefixes:plankMeshes},
    {sourceName:"Pier_&_canoe",x0:-1.91,x1:1.41,z0:8.356,z1:9.138,y:.1915,sourceMeshPrefixes:plankMeshes},
    {sourceName:"Mellow_cafe__sculpted_cottage",x0:-7.33,x1:-1.87,z0:-5.969,z1:-1.477,y:.1915,sourceMeshPrefixes:plankMeshes},
    {sourceName:"Hammock_terrace",x0:-7.57,x1:-3.13,z0:2.456,z1:4.828,y:.1915,sourceMeshPrefixes:plankMeshes},
  ],
  floors: 1,
  floorHeight: 3.8,
  bodyRadius: 0.18,
  navRadius: 0.24,
  bounds: { x0: -12, x1: 12, z0: -12, z1: 12 },
  spawn: {"id": "spawn", "floor": 0, "x": -0.1, "z": -3.0, "yaw": 3.1416, "action": "stand", "zone": "entry"},
  stations: {
    // Boss and employees gather or pause on real ground. The old
    // cafe/lounge/meeting camera points have no seats; some were on
    // raised boardwalk meshes ignored by the flat navigation plane.
    // Keep the same leisure zones and station IDs, adjust only those
    // unsupported points to nearby measured sand surfaces.
    bossSeat: {"id": "boss-seat", "floor": 0, "x": -1.55, "z": -1.25, "yaw": -2.191, "action": "stand", "zone": "cafe"},
    bossBoard: {"id": "boss-board", "floor": 0, "x": 0.2, "z": 1.7, "yaw": 0, "action": "stand", "zone": "beach"},
    desks: [
      {"id": "desk-seat-0", "floor": 0, "x": 0.1, "z": -1.28, "yaw": 2.2426, "action": "stand", "zone": "surf"},
      {"id": "desk-seat-1", "floor": 0, "x": 0.75, "z": 1.35, "yaw": 1.238, "action": "stand", "zone": "beach"},
      {"id": "desk-seat-2", "floor": 0, "x": -1.9, "z": 0.35, "yaw": -1.024, "action": "stand", "zone": "grove"},
      {"id": "desk-seat-3", "floor": 0, "x": 3.5, "z": -1.55, "yaw": 2.4702, "action": "stand", "zone": "light"},
    ],
    meet: [
      {"id": "meet-0", "floor": 0, "x": 1.12, "z": 1.7, "yaw": -1.5707963, "action": "stand", "zone": "beach"},
      {"id": "meet-1", "floor": 0, "x": 1.7, "z": 1.7, "yaw": -1.5707963, "action": "stand", "zone": "beach"},
      {"id": "meet-2", "floor": 0, "x": -1.1, "z": 1.65, "yaw": 1.5323537, "action": "stand", "zone": "beach"},
      {"id": "meet-3", "floor": 0, "x": -0.72, "z": 1.2, "yaw": 1.08, "action": "stand", "zone": "beach"},
      {"id": "meet-4", "floor": 0, "x": 0.18, "z": 0.65, "yaw": 0.019, "action": "stand", "zone": "beach"},
      {"id": "meet-5", "floor": 0, "x": 1.1, "z": 1.15, "yaw": -1.02, "action": "stand", "zone": "beach"},
    ],
    // These four destinations are scenery overlooks, not furniture.
    // Keep them in the leisure patrol pool, but never pose a character
    // as seated or reclining at an unsupported world-space point.
    // Four geometry-calibrated loungers use separate player-only interactions.
    // The fifth lounger and hammock remain noninteractive until clearance is proven.
    sofa: [
      {"id": "sofa-0", "floor": 0, "x": -2.46, "z": 1.7, "yaw": -1.0442, "action": "stand", "zone": "hammock"},
      {"id": "sofa-1", "floor": 0, "x": 0.15, "z": 0.9, "yaw": 1.238, "action": "stand", "zone": "beach"},
      {"id": "sofa-2", "floor": 0, "x": 1.05, "z": 5.45, "yaw": 0.7682, "action": "stand", "zone": "pier"},
      {"id": "sofa-3", "floor": 0, "x": -2.1, "z": -0.55, "yaw": -1.024, "action": "stand", "zone": "grove"},
    ],
    coffeeStools: [
      {"id": "coffee-0", "floor": 0, "x": -1.2, "z": -0.9, "yaw": -2.191, "action": "stand", "zone": "cafe"},
      {"id": "coffee-1", "floor": 0, "x": -0.5, "z": -0.5, "yaw": -2.191, "action": "stand", "zone": "cafe"},
    ],
    coffeeBack: {"id": "coffee-back", "floor": 0, "x": -0.85, "z": -1.3, "yaw": -2.191, "action": "stand", "zone": "cafe"},
    designSeat: {"id": "design-seat", "floor": 0, "x": -1.5, "z": -0.1, "yaw": -1.024, "action": "stand", "zone": "grove"},
    wander: [
      {"id": "wander-entry", "floor": 0, "x": -0.75, "z": -3.5, "yaw": 3.1416, "action": "stand", "zone": "entry"},
      {"id": "wander-cafe", "floor": 0, "x": -1.85, "z": -0.6, "yaw": -2.191, "action": "stand", "zone": "cafe"},
      {"id": "wander-beach", "floor": 0, "x": -0.55, "z": 1.45, "yaw": 1.238, "action": "stand", "zone": "beach"},
      {"id": "wander-hammock", "floor": 0, "x": -1.85, "z": 2.55, "yaw": -1.0442, "action": "stand", "zone": "hammock"},
      {"id": "wander-pier", "floor": 0, "x": 0.3, "z": 6.3, "yaw": 0.7682, "action": "stand", "zone": "pier"},
      {"id": "wander-surf", "floor": 0, "x": 0.85, "z": -1.75, "yaw": 2.2426, "action": "stand", "zone": "surf"},
      {"id": "wander-grove", "floor": 0, "x": -1.15, "z": 0.65, "yaw": -1.024, "action": "stand", "zone": "grove"},
      {"id": "wander-light", "floor": 0, "x": 2.85, "z": -1.35, "yaw": 2.4702, "action": "stand", "zone": "light"},
      {"id": "wander-crab", "floor": 0, "x": 2.25, "z": 4.7, "yaw": 1.1426, "action": "stand", "zone": "crab"},
    ],
  },
  colliders: [{"floor": 0, "x0": -6.755000000000001, "z0": -6.63, "x1": -2.5450000000000004, "z1": -2.5300000000000002, "label": "island"}, {"floor": 0, "x0": -2.0100000000000002, "z0": -5.725, "x1": 0.21000000000000008, "z1": -4.275, "label": "island"}, {"floor": 0, "x0": 2.305, "z0": -0.14500000000000002, "x1": 3.235, "z1": 1.565, "label": "island"}, {"floor": 0, "x0": 3.6350000000000007, "z0": -0.18500000000000005, "x1": 4.565, "z1": 1.525, "label": "island"}, {"floor": 0, "x0": 3.9350000000000005, "z0": 1.7149999999999999, "x1": 4.865, "z1": 3.425, "label": "island"}, {"floor": 0, "x0": 5.265000000000001, "z0": 1.6749999999999998, "x1": 6.195, "z1": 3.385, "label": "island"}, {"floor": 0, "x0": 3.625, "z0": 3.4150000000000005, "x1": 4.555, "z1": 5.125, "label": "island"}, {"floor": 0, "x0": -7.645, "z0": 3.14, "x1": -3.195, "z1": 4.220000000000001, "label": "island"}, {"floor": 0, "x0": 0.7000000000000002, "z0": -3.8000000000000003, "x1": 3.7, "z1": -2.1, "label": "island"}],
  circles: [{"floor": 0, "x": -6.33, "z": -1.2799999999999998, "r": 0.28, "label": "island"}, {"floor": 0, "x": -5.31, "z": -2.38, "r": 0.28, "label": "island"}, {"floor": 0, "x": -5.84, "z": -1.88, "r": 0.6, "label": "island"}, {"floor": 0, "x": -3.95, "z": -1.21, "r": 0.28, "label": "island"}, {"floor": 0, "x": -2.9299999999999997, "z": -2.31, "r": 0.28, "label": "island"}, {"floor": 0, "x": -3.46, "z": -1.81, "r": 0.6, "label": "island"}, {"floor": 0, "x": -6.55, "z": -0.55, "r": 0.48, "label": "island"}, {"floor": 0, "x": -2.05, "z": -6.0, "r": 0.48, "label": "island"}, {"floor": 0, "x": 3.0, "z": -5.52, "r": 0.48, "label": "island"}, {"floor": 0, "x": 6.5, "z": -1.6, "r": 0.48, "label": "island"}, {"floor": 0, "x": -6.2, "z": 2.8, "r": 0.48, "label": "island"}, {"floor": 0, "x": 4.65, "z": 4.25, "r": 0.48, "label": "island"}, {"floor": 0, "x": -6.4, "z": -3.64, "r": 0.19, "label": "island"}, {"floor": 0, "x": -6.75, "z": -2.85, "r": 0.19, "label": "island"}, {"floor": 0, "x": -2.5, "z": -5.95, "r": 0.19, "label": "island"}, {"floor": 0, "x": 2.6, "z": -4.42, "r": 0.19, "label": "island"}, {"floor": 0, "x": 6.0, "z": -2.9, "r": 0.19, "label": "island"}, {"floor": 0, "x": 5.45, "z": 5.3, "r": 0.19, "label": "island"}, {"floor": 0, "x": -4.7, "z": 5.35, "r": 0.19, "label": "island"}, {"floor": 0, "x": 3.45, "z": 0.1, "r": 0.24, "label": "island"}, {"floor": 0, "x": 5.08, "z": 1.96, "r": 0.24, "label": "island"}, {"floor": 0, "x": 3.55, "z": 3.72, "r": 0.24, "label": "island"}, {"floor": 0, "x": 3.0, "z": 1.3, "r": 0.42, "label": "island"}, {"floor": 0, "x": 4.95, "z": 3.6, "r": 0.42, "label": "island"}, {"floor": 0, "x": 2.4, "z": 0.42, "r": 0.63, "label": "island"}, {"floor": 0, "x": -0.1, "z": -6.75, "r": 0.4, "label": "island"}],
  sceneActivities: { entry:"greet", cafe:"sip", beach:"photo", hammock:"chat", pier:"photo", surf:"cheer", grove:"chat", light:"photo", crab:"photo" },
  zones: [{"id": "entry", "name": "晴屿入口", "floor": 0, "point": [-0.1, -3.0], "look": [-0.1, -6.75], "ring": true}, {"id": "cafe", "name": "晴屿茶屋", "floor": 0, "point": [-1.2, -0.9], "look": [-4.7, -3.4], "ring": true}, {"id": "beach", "name": "日光沙滩", "floor": 0, "point": [0.15, 0.9], "look": [4.2, 2.3], "ring": true}, {"id": "hammock", "name": "椰林吊床", "floor": 0, "point": [-2.46, 2.0], "look": [-5.35, 3.68], "ring": true}, {"id": "pier", "name": "海风码头", "floor": 0, "point": [-0.25, 5.45], "look": [2.6, 8.4], "ring": true}, {"id": "surf", "name": "沙滩游戏", "floor": 0, "point": [0.1, -1.28], "look": [2.2, -2.95], "ring": true}, {"id": "grove", "name": "椰林花径", "floor": 0, "point": [-1.5, -0.1], "look": [-6.1, 2.7], "ring": true}, {"id": "light", "name": "灯塔望景", "floor": 0, "point": [3.5, -2.3], "look": [6.98, -6.68], "ring": true}, {"id": "crab", "name": "浅滩小蟹", "floor": 0, "point": [2.25, 4.7], "look": [4.66, 5.8], "ring": true}],
  hotspots: [
    {"id": "tasks", "floor": 0, "x": -0.1, "y": 1.1, "z": -6.75, "w": 1.8, "h": 2.2, "d": 1.8},
    {"id": "announcements", "floor": 0, "x": 2.2, "y": 1.0, "z": -2.95, "w": 1.8, "h": 2.0, "d": 1.8},
    {"id": "meeting", "floor": 0, "x": 0.2, "y": 0.7, "z": 1.7, "w": 2.6, "h": 1.4, "d": 2.6},
    {"id": "coffee", "floor": 0, "x": -4.7, "y": 1.1, "z": -3.4, "w": 2.4, "h": 2.2, "d": 2.4},
    {"id": "music", "floor": 0, "x": 2.6, "y": 1.0, "z": 8.4, "w": 2.0, "h": 2.0, "d": 2.0},
    {"id": "sofa", "floor": 0, "x": -5.35, "y": 1.0, "z": 3.68, "w": 2.2, "h": 2.0, "d": 2.2},
    {"id": "portal", "floor": 0, "x": -0.1, "y": 1.1, "z": -5.2, "w": 1.6, "h": 2.2, "d": 1.2},
  ],
  godHidePatterns: ["optional backdrop"],
  floorGroupPatterns: [],
  // Lighting exactly as the supplied HTML (hemisphere 0.98, sun 2.15,
  // fill 0.47, envIntensity 0.48, exposure 0.96, PCFSoft 2048,
  // no fog) plus its sky gradient + ocean disc for third-person.
  environment: {
    background: 0xa0cbd1,
    fog: 0xa0cbd1,
    fogDensity: 0,
    hemisphere: { sky: 0xfef7dd, ground: 0x96ac91, intensity: 0.98 },
    sun: { color: 0xfff3db, intensity: 2.15, position: [-14, 20, 12] },
    fill: { color: 0xd9efff, intensity: 0.47, position: [13, 9, -9] },
    exposure: 0.96,
    envIntensity: 0.48,
    pixelRatioCap: 1.5,
    shadowType: "soft",
    shadowExtent: 15,
    shadowFar: 65,
    sky: {
      stops: ["#75B6D4", "#B3DEDD", "#D8ECE5", "#ACD8D7"],
      ocean: true,
      oceanY: -0.51,
    },
  },
  // Overview framing from the HTML's orthographic camera
  // (theta 0.89, phi 0.75, 27.7m wide): perspective equivalent.
  godView: { target: [0, 0], targetY: 0.5, yaw: 0.89, elevation: 0.75, dist: 21.5 },
};
