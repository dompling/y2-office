// Scene activity configuration: what characters can do in each place.
// Keyed by map id, then zone id. Characters arriving at a stand station
// in that zone perform the configured activity (see engine/sceneActivity
// for clips). New maps: add an entry here; unlisted zones fall back to
// zone-name semantics. This file is the single place to edit activities.
export type SceneActivityKind = "sip" | "photo" | "chat" | "greet" | "cheer" | "point" | "run" | "lift" | "yoga" | "drink";

export const SCENE_ACTIVITIES: Record<string, Record<string, SceneActivityKind>> = {
  "y2-office": {
    lobby: "greet", work: "point", coffee: "sip", lounge: "chat",
    stair: "greet", meeting: "chat", boss: "chat", gallery: "photo",
    board: "point", portal: "greet",
    "gym-cardio":"run","gym-strength":"lift","gym-yoga":"yoga","gym-water":"drink","gym-entry":"greet",
  },
  "qingyu-island": {
    entry: "greet", cafe: "sip", beach: "photo", hammock: "chat",
    pier: "photo", surf: "cheer", grove: "chat", light: "photo", crab: "photo",
  },
  "lumen-station": {
    entry: "greet", core: "point", rocket: "photo", control: "point",
    lab: "point", lounge: "chat", gate: "greet",
  },
};

export function sceneActivitiesForMap(mapId: string): Record<string, SceneActivityKind> | undefined {
  return SCENE_ACTIVITIES[mapId==="y2-office-v2"?"y2-office":mapId];
}
