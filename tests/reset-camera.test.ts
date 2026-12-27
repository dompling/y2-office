import assert from "node:assert/strict";
import {describe, it} from "node:test";
import {resetCameraCandidates, THIRD_PERSON} from "../client/src/engine/cameraInput";

// Owner screenshot 2026-12-27: character near a wall, reset view only
// toasted "重置视角受阻". Reset must search around the character.
describe("reset camera candidates", () => {
  it("starts with the default rear preset", () => {
    const [first] = resetCameraCandidates(1.2);
    assert.equal(first!.yaw, 1.2);
    assert.equal(first!.elevation, THIRD_PERSON.pitch);
    assert.equal(first!.distance, THIRD_PERSON.distance);
  });
  it("swings a full circle so a wall behind cannot block every view", () => {
    const yaws = resetCameraCandidates(0).map(c => Math.round(c.yaw * 180 / Math.PI));
    for (const deg of [30, -30, 90, -90, 180]) assert.ok(yaws.includes(deg), String(deg));
  });
  it("offers closer, higher fallbacks before swinging", () => {
    const c = resetCameraCandidates(0);
    assert.ok(c[1]!.distance < c[0]!.distance && c[1]!.elevation > c[0]!.elevation);
    assert.ok(c.every(x => x.distance >= 2 && x.elevation <= 1));
  });
});
