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
