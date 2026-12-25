import test from "node:test";
import assert from "node:assert/strict";
import {
  getThemeAtmosphere,
  resolveSceneTheme,
  resolveSurroundingsEnabled,
} from "../client/src/engine/themeAtmosphere";

test("surroundings URL switch defaults enabled and cleanly disables on 0/false/off", () => {
  assert.equal(resolveSurroundingsEnabled(""), true);
  assert.equal(resolveSurroundingsEnabled(undefined), true);
  assert.equal(resolveSurroundingsEnabled("?surroundings=1"), true);
  assert.equal(resolveSurroundingsEnabled("?surroundings=0"), false);
  assert.equal(resolveSurroundingsEnabled("?foo=bar&surroundings=0"), false);
  assert.equal(resolveSurroundingsEnabled("?surroundings=false"), false);
  assert.equal(resolveSurroundingsEnabled("?surroundings=off"), false);
});

test("resolveSceneTheme maps dark strictly and falls back to light", () => {
  assert.equal(resolveSceneTheme("dark"), "dark");
  assert.equal(resolveSceneTheme("light"), "light");
  assert.equal(resolveSceneTheme(null), "light");
  assert.equal(resolveSceneTheme(undefined), "light");
});

test("day and night atmospheres return distinct palettes aligned with brand colors", () => {
  for (const mapId of ["y2-office", "qingyu-island"]) {
    const day = getThemeAtmosphere(mapId, "light");
    const night = getThemeAtmosphere(mapId, "dark");
    assert.notEqual(day.background, night.background);
    assert.notEqual(day.skyTop, night.skyTop);
    assert.notEqual(day.fogColor, night.fogColor);
    assert.ok(day.fogDensity > 0 && day.fogDensity <= 0.02);
    assert.ok(night.fogDensity > 0 && night.fogDensity <= 0.02);
    assert.equal(day.plinthColor, 0x0a211d);
    assert.equal(day.brassTrimColor, 0xdfb36a);
  }
});
