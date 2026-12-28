/** Scene-designed activity at a destination, by zone semantics.
 * Every map (current and future) gets activities from its zone names:
 * cafe/coffee sip, beach/pier/light look+photo, hammock/lounge rest-chat,
 * lab/control/board work-talk, entry/gate/lobby greet, else chat. */
export type SceneActivity = "sip" | "photo" | "chat" | "greet" | "cheer" | "point" | "run" | "lift" | "yoga" | "drink";
export function sceneActivityForZone(zone: string): SceneActivity {
  const z = zone.toLowerCase();
  if (/cafe|coffee|tea/.test(z)) return "sip";
  if (/beach|pier|light|surf|crab|gallery|rocket|gate-view|look/.test(z)) return "photo";
  if (/entry|gate|lobby|portal|stair/.test(z)) return "greet";
  if (/lab|control|core|board|work|design/.test(z)) return "point";
  if (/hammock|lounge|sofa|grove|rest/.test(z)) return "chat";
  return "chat";
}
export function resolveSceneActivity(
  config: Record<string, SceneActivity> | undefined, zone: string,
): SceneActivity {
  return config?.[zone] ?? sceneActivityForZone(zone);
}
export const SCENE_ACTIVITY_CLIP: Record<SceneActivity, string> = {
  sip: "CoffeeStanding", photo: "PhotoPose", chat: "Talk",
  greet: "Wave", cheer: "Cheer", point: "Point",
  run:"Run",lift:"GymLift",yoga:"GymYoga",drink:"GymDrink",
};
