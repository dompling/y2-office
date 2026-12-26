import {test,expect} from "bun:test";
import {sceneActivityForZone} from "../client/src/engine/sceneActivity";
test("scene zones map to activities on every map",()=>{
  expect(sceneActivityForZone("cafe")).toBe("sip");
  expect(sceneActivityForZone("coffee")).toBe("sip");
  expect(sceneActivityForZone("beach")).toBe("photo");
  expect(sceneActivityForZone("light")).toBe("photo");
  expect(sceneActivityForZone("rocket")).toBe("photo");
  expect(sceneActivityForZone("entry")).toBe("greet");
  expect(sceneActivityForZone("lab")).toBe("point");
  expect(sceneActivityForZone("hammock")).toBe("chat");
  expect(sceneActivityForZone("unknown-new-map-zone")).toBe("chat");
});
import {SCENE_ACTIVITIES,sceneActivitiesForMap} from "../client/src/maps/sceneActivities.config";
test("config file covers all maps and zones",()=>{
  expect(Object.keys(SCENE_ACTIVITIES).sort()).toEqual(["lumen-station","qingyu-island","y2-office"]);
  expect(sceneActivitiesForMap("qingyu-island")?.cafe).toBe("sip");
  expect(sceneActivitiesForMap("lumen-station")?.rocket).toBe("photo");
  expect(sceneActivitiesForMap("y2-office")?.coffee).toBe("sip");
  expect(sceneActivitiesForMap("future-map")).toBeUndefined();
});
