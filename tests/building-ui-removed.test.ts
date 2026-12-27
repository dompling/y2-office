import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import {describe, it} from "node:test";

// Owner decision 2026-12-27: the standalone building UI did not meet the
// requirement. Remove its interface from the scene, keep the building
// engine (domain/editor/runtime) for a future expansion feature that
// builds directly on the existing map.
describe("building UI removed, engine kept", () => {
  const scene = readFileSync(new URL("../client/src/OfficeScene.tsx", import.meta.url), "utf8");
  it("scene mounts no building entry or workshop", () => {
    assert.doesNotMatch(scene, /WorkshopButton|WorkshopEntry|buildingOpen|自由建造/);
  });
  it("building engine remains for map expansion", () => {
    for (const f of [
      "../client/src/world/domain/blueprint.ts",
      "../client/src/world/editor/roomBuilder.ts",
      "../client/src/world/editor/BuildSurface.tsx",
      "../client/src/world/runtime/parcel.ts",
    ]) assert.equal(existsSync(new URL(f, import.meta.url)), true, f);
  });
});
