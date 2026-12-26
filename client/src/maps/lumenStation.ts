// Original CC BY/CC0 user-delivered 星环观测站 map. Scene floor and
// collider data come from its existing navigation document, not a new model.
// The source navigation p values are camera eyes. Stand anchors below
// are shifted/projected onto the flat floor with conservative clearance;
// no unverified seated/body pose is claimed.
import type { OfficeMapPlugin } from "./types";
import assetUrl from "../assets/lumen-station.glb.gz";
import { glbResource, MiB } from "../plugins/types";
export const lumenStationMap: OfficeMapPlugin = {
  modelAsset: glbResource("map/lumen-station/building",assetUrl,8*MiB,20*MiB),

  "id": "lumen-station",
  "name": "星环观测站",
  "subtitle": "LUMEN · Q版科技地图",
  "description": "环形未来科学馆。当前岗位点采用经过保守碰撞校验的站立锚点；不冒充已校准的椅子动作。传送门与展品保留。",
  "background": "星环观测站：未来科学展厅，全息星图、月球号火箭、飞行控制、科研舱、星光休息区与传送门。员工在展厅安全站点活动，任务仍按办公室流程讨论。",
  "credits": [
    {
      "label": "Space Station Hub · vinish.dev (CC BY 4.0)",
      "url": "https://vinish.dev/free-3d-models/sci-fi-game-worlds/space-station-hub"
    },
    {
      "label": "Cartoon Rocket Ship · Mint (CC0)",
      "url": "https://mint.gg/free-3d-models/cartoon-rocket-ship"
    },
    {
      "label": "CC BY 4.0 licence",
      "url": "https://creativecommons.org/licenses/by/4.0/"
    }
  ],
  "schemaVersion": 1,
  "engineVersion": 1,
  "coordinates": "metre-y-up-forward-z",
  "requiredCapabilities": [
    "building",
    "physics",
    "navigation",
    "hotspots"
  ],
  "nodeGroups": [
    {
      "id": "base",
      "pathPrefix": "01 / base surface",
      "label": "基础地面",
      "required": true
    },
    {
      "id": "architecture",
      "pathPrefix": "02 / architecture",
      "label": "环形场馆",
      "required": true
    },
    {
      "id": "core",
      "pathPrefix": "Core / star map",
      "label": "全息台",
      "required": true
    },
    {
      "id": "control",
      "pathPrefix": "Control / flight station",
      "label": "控制台",
      "required": true
    },
    {
      "id": "lab",
      "pathPrefix": "Workshop / sample garden",
      "label": "科研舱",
      "required": true
    },
    {
      "id": "rocket",
      "pathPrefix": "Rocket / exploration exhibit",
      "label": "月球火箭",
      "required": true
    },
    {
      "id": "lounge",
      "pathPrefix": "Discovery lounge",
      "label": "休息区",
      "required": true
    },
    {
      "id": "gate",
      "pathPrefix": "Portal / sky gate",
      "label": "传送门",
      "required": true
    }
  ],
  "sceneObjects": [],
  "modelYOffset": -0.024,
  "walkArea": {
    "radius": 10.55
  },
  "floors": 1,
  "floorHeight": 3.8,
  "bodyRadius": 0.2,
  "navRadius": 0.27,
  "bounds": {
    "x0": -12,
    "x1": 12,
    "z0": -12,
    "z1": 12
  },
  "spawn": {
    "id": "spawn",
    "floor": 0,
    "x": 0,
    "z": 6.4,
    "yaw": 2.9495,
    "action": "stand",
    "zone": "entry"
  },
  "stations": {
    "bossSeat": {
      "id": "boss-station",
      "floor": 0,
      "x": -2.4,
      "z": -4.15,
      "yaw": -2.3884,
      "action": "stand",
      "zone": "lab"
    },
    "bossBoard": {
      "id": "boss-board",
      "floor": 0,
      "x": 0,
      "z": 3.2,
      "yaw": 3.1416,
      "action": "stand",
      "zone": "core"
    },
    "desks": [
      {
        "id": "desk-0",
        "floor": 0,
        "x": -3.5,
        "z": -2.8,
        "yaw": -1.3416,
        "action": "stand",
        "zone": "control"
      },
      {
        "id": "desk-1",
        "floor": 0,
        "x": -2.3,
        "z": -2.8,
        "yaw": -1.4056,
        "action": "stand",
        "zone": "control"
      },
      {
        "id": "desk-2",
        "floor": 0,
        "x": -2.651,
        "z": -1.951,
        "yaw": -1.6094,
        "action": "stand",
        "zone": "control"
      },
      {
        "id": "desk-3",
        "floor": 0,
        "x": -1.2,
        "z": -4.15,
        "yaw": -2.2219,
        "action": "stand",
        "zone": "lab"
      },
      {
        "id": "desk-4",
        "floor": 0,
        "x": -1.551,
        "z": -3.301,
        "yaw": -2.3815,
        "action": "stand",
        "zone": "lab"
      },
      {
        "id": "desk-5",
        "floor": 0,
        "x": -3.559,
        "z": -3.839,
        "yaw": -2.6586,
        "action": "stand",
        "zone": "lab"
      }
    ],
    "meet": [
      {
        "id": "meet-0",
        "floor": 0,
        "x": 2.404,
        "z": 2.404,
        "yaw": -2.3562,
        "action": "stand",
        "zone": "core"
      },
      {
        "id": "meet-1",
        "floor": 0,
        "x": 3.4,
        "z": 0,
        "yaw": -1.5708,
        "action": "stand",
        "zone": "core"
      },
      {
        "id": "meet-2",
        "floor": 0,
        "x": 2.404,
        "z": -2.404,
        "yaw": -0.7854,
        "action": "stand",
        "zone": "core"
      },
      {
        "id": "meet-3",
        "floor": 0,
        "x": 0,
        "z": -3.4,
        "yaw": 0,
        "action": "stand",
        "zone": "core"
      },
      {
        "id": "meet-4",
        "floor": 0,
        "x": -1.631,
        "z": -2.197,
        "yaw": 0.6387,
        "action": "stand",
        "zone": "core"
      },
      {
        "id": "meet-5",
        "floor": 0,
        "x": -3.4,
        "z": 0,
        "yaw": 1.5708,
        "action": "stand",
        "zone": "core"
      },
      {
        "id": "meet-6",
        "floor": 0,
        "x": -2.404,
        "z": 2.404,
        "yaw": 2.3562,
        "action": "stand",
        "zone": "core"
      }
    ],
    "sofa": [
      {
        "id": "rest-0",
        "floor": 0,
        "x": 2.8,
        "z": 5,
        "yaw": 1.9101,
        "action": "stand",
        "zone": "lounge"
      },
      {
        "id": "rest-1",
        "floor": 0,
        "x": 3.4,
        "z": 6.039,
        "yaw": 2.2454,
        "action": "stand",
        "zone": "lounge"
      },
      {
        "id": "rest-2",
        "floor": 0,
        "x": 2.489,
        "z": 6.159,
        "yaw": 2.1371,
        "action": "stand",
        "zone": "lounge"
      },
      {
        "id": "rest-3",
        "floor": 0,
        "x": 1.761,
        "z": 5.6,
        "yaw": 1.956,
        "action": "stand",
        "zone": "lounge"
      },
      {
        "id": "rest-4",
        "floor": 0,
        "x": 1.641,
        "z": 4.689,
        "yaw": 1.7635,
        "action": "stand",
        "zone": "lounge"
      },
      {
        "id": "rest-5",
        "floor": 0,
        "x": 2.2,
        "z": 3.961,
        "yaw": 1.611,
        "action": "stand",
        "zone": "lounge"
      }
    ],
    "coffeeStools": [
      {
        "id": "break-0",
        "floor": 0,
        "x": 1.2,
        "z": 6.4,
        "yaw": 3.0806,
        "action": "stand",
        "zone": "entry"
      },
      {
        "id": "break-1",
        "floor": 0,
        "x": 0.849,
        "z": 7.249,
        "yaw": 3.0503,
        "action": "stand",
        "zone": "entry"
      },
      {
        "id": "break-2",
        "floor": 0,
        "x": 0,
        "z": 7.6,
        "yaw": 2.9717,
        "action": "stand",
        "zone": "entry"
      }
    ],
    "coffeeBack": {
      "id": "coffee-back",
      "floor": 0,
      "x": 3.111,
      "z": 3.841,
      "yaw": 1.584,
      "action": "stand",
      "zone": "lounge"
    },
    "designSeat": {
      "id": "design",
      "floor": 0,
      "x": 3,
      "z": -1,
      "yaw": 2.599,
      "action": "stand",
      "zone": "rocket"
    },
    "wander": [
      {
        "id": "wander-entry",
        "floor": 0,
        "x": -0.849,
        "z": 7.249,
        "yaw": 2.8836,
        "action": "stand",
        "zone": "entry"
      },
      {
        "id": "wander-core",
        "floor": 0,
        "x": -3.243,
        "z": 2.55,
        "yaw": 2.2372,
        "action": "stand",
        "zone": "core"
      },
      {
        "id": "wander-rocket",
        "floor": 0,
        "x": 4.2,
        "z": -1,
        "yaw": 2.8966,
        "action": "stand",
        "zone": "rocket"
      },
      {
        "id": "wander-control",
        "floor": 0,
        "x": -3.5,
        "z": -1.6,
        "yaw": -1.7359,
        "action": "stand",
        "zone": "control"
      },
      {
        "id": "wander-lab",
        "floor": 0,
        "x": -3.439,
        "z": -4.75,
        "yaw": -2.4954,
        "action": "stand",
        "zone": "lab"
      },
      {
        "id": "wander-lounge",
        "floor": 0,
        "x": 3.839,
        "z": 4.4,
        "yaw": 1.8197,
        "action": "stand",
        "zone": "lounge"
      },
      {
        "id": "wander-gate",
        "floor": 0,
        "x": 0,
        "z": 5.5,
        "yaw": 0,
        "action": "stand",
        "zone": "gate"
      }
    ]
  },
  "colliders": [
    {
      "floor": 0,
      "x0": -7.1000000000000005,
      "z0": -3.875,
      "x1": -5.3,
      "z1": -2.125
    },
    {
      "floor": 0,
      "x0": -7.300000000000001,
      "z0": -1.775,
      "x1": -5.5,
      "z1": -0.025000000000000022
    },
    {
      "floor": 0,
      "x0": -6.6000000000000005,
      "z0": -6.075,
      "x1": -4.8,
      "z1": -4.325
    },
    {
      "floor": 0,
      "x0": -7.175,
      "z0": -8.3,
      "x1": -6.425,
      "z1": -7.1000000000000005
    },
    {
      "floor": 0,
      "x0": -6.175,
      "z0": -8.3,
      "x1": -5.425,
      "z1": -7.1000000000000005
    },
    {
      "floor": 0,
      "x0": -5.175,
      "z0": -8.3,
      "x1": -4.425,
      "z1": -7.1000000000000005
    },
    {
      "floor": 0,
      "x0": -3.7,
      "z0": -10.03,
      "x1": -1.5,
      "z1": -8.47
    },
    {
      "floor": 0,
      "x0": -8.2,
      "z0": -6.65,
      "x1": -6.5,
      "z1": -5.65
    },
    {
      "floor": 0,
      "x0": 4.375,
      "z0": 2.1900000000000004,
      "x1": 7.425000000000001,
      "z1": 3.21
    },
    {
      "floor": 0,
      "x0": 3.8249999999999997,
      "z0": 4.890000000000001,
      "x1": 6.875,
      "z1": 5.91
    },
    {
      "floor": 0,
      "x0": -2.5,
      "z0": 8.700000000000001,
      "x1": 2.5,
      "z1": 9.1
    }
  ],
  "circles": [
    {
      "floor": 0,
      "x": 0,
      "z": 0,
      "r": 2.12
    },
    {
      "floor": 0,
      "x": -3.25,
      "z": -7.3,
      "r": 1.1
    },
    {
      "floor": 0,
      "x": -8.4,
      "z": 2.3,
      "r": 0.75
    },
    {
      "floor": 0,
      "x": -6.6,
      "z": 3.75,
      "r": 0.75
    },
    {
      "floor": 0,
      "x": 5.05,
      "z": -4.45,
      "r": 2.4
    },
    {
      "floor": 0,
      "x": 5.5,
      "z": 4,
      "r": 0.87
    },
    {
      "floor": 0,
      "x": 8,
      "z": 4.4,
      "r": 0.72
    },
    {
      "floor": 0,
      "x": 8.7,
      "z": 1.75,
      "r": 0.72
    },
    {
      "floor": 0,
      "x": -8.5,
      "z": 5.5,
      "r": 0.72
    }
  ],
  "sceneActivities": { entry:"greet", core:"point", rocket:"photo", control:"point", lab:"point", lounge:"chat", gate:"greet" },
  "zones": [
    {
      "id": "entry",
      "name": "星环入口",
      "floor": 0,
      "point": [
        0,
        6.4
      ],
      "look": [
        1.75,
        -2.6
      ],
      "ring": true
    },
    {
      "id": "core",
      "name": "星图中庭",
      "floor": 0,
      "point": [
        -2.55,
        2.15
      ],
      "look": [
        0,
        0
      ],
      "ring": true
    },
    {
      "id": "rocket",
      "name": "月球号",
      "floor": 0,
      "point": [
        3,
        -1
      ],
      "look": [
        5.05,
        -4.4
      ],
      "ring": true
    },
    {
      "id": "control",
      "name": "飞行控制",
      "floor": 0,
      "point": [
        -3.5,
        -2.8
      ],
      "look": [
        -6.5,
        -2.1
      ],
      "ring": true
    },
    {
      "id": "lab",
      "name": "科学工作舱",
      "floor": 0,
      "point": [
        -2.4,
        -4.15
      ],
      "look": [
        -5.4,
        -7.35
      ],
      "ring": true
    },
    {
      "id": "lounge",
      "name": "星光休息舱",
      "floor": 0,
      "point": [
        2.8,
        5
      ],
      "look": [
        6.2,
        3.8
      ],
      "ring": true
    },
    {
      "id": "gate",
      "name": "传送门",
      "floor": 0,
      "point": [
        0,
        5.5
      ],
      "look": [
        0,
        8.9
      ],
      "ring": true
    }
  ],
  "hotspots": [
    {
      "id": "tasks",
      "floor": 0,
      "x": -6.5,
      "y": 1.05,
      "z": -2.1,
      "w": 2.5,
      "h": 1.7,
      "d": 1.7
    },
    {
      "id": "announcements",
      "floor": 0,
      "x": -5.4,
      "y": 1.48,
      "z": -7.35,
      "w": 2,
      "h": 2,
      "d": 1.7
    },
    {
      "id": "meeting",
      "floor": 0,
      "x": 0,
      "y": 2.03,
      "z": 0,
      "w": 3.1,
      "h": 2,
      "d": 3.1
    },
    {
      "id": "sofa",
      "floor": 0,
      "x": 6.2,
      "y": 1.15,
      "z": 3.8,
      "w": 2,
      "h": 1.4,
      "d": 2
    },
    {
      "id": "portal",
      "floor": 0,
      "x": 0,
      "y": 2,
      "z": 8.9,
      "w": 4,
      "h": 3,
      "d": 0.8
    }
  ],
  "godHidePatterns": [
    "ROOF",
    "optional backdrop"
  ],
  "floorGroupPatterns": [],
  "environment": {
    "background": 15725044,
    "fog": 15725044,
    "fogDensity": 0,
    "hemisphere": {
      "sky": 16777215,
      "ground": 10526880,
      "intensity": 1.1
    },
    "sun": {
      "color": 16772060,
      "intensity": 1.9,
      "position": [
        -12,
        18,
        8
      ]
    },
    "fill": {
      "color": 12108031,
      "intensity": 0.75,
      "position": [
        8,
        8,
        -6
      ]
    },
    "exposure": 1.02,
    "envIntensity": 0.48,
    "pixelRatioCap": 1.4,
    "shadowType": "soft",
    "shadowExtent": 16,
    "shadowFar": 60
  },
  "godView": {
    "target": [
      0,
      0
    ],
    "targetY": 0.5,
    "yaw": 0.8,
    "elevation": 0.85,
    "dist": 22
  }

};
