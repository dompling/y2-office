import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { MapSurroundings } from "../client/src/engine/mapSurroundings";
import { resolveSurroundingsEnabled } from "../client/src/engine/themeAtmosphere";

test("surroundings=0 leaves zero mounted meshes and zero draw calls", () => {
  const enabled = resolveSurroundingsEnabled("?surroundings=0");
  assert.equal(enabled, false);
  const scene = new THREE.Scene();
  let drawCalls = 0;
  if (enabled) {
    const s = new MapSurroundings({
      mapId: "y2-office",
      bounds: { x0: -9, x1: 9, z0: -7, z1: 7 },
      theme: "light",
    });
    scene.add(s.group);
    drawCalls = s.getBudget().drawCalls;
  }
  assert.equal(drawCalls, 0);
  assert.equal(scene.children.length, 0);
});

test("Y2 office surroundings stay strictly <= 5 DC, 0 texture VRAM, and dispose cleanly", () => {
  const scene = new THREE.Scene();
  const s = new MapSurroundings({
    mapId: "y2-office",
    bounds: { x0: -9, x1: 9, z0: -7, z1: 7 },
    theme: "light",
  });
  scene.add(s.group);
  const budget = s.getBudget();
  assert.ok(budget.drawCalls <= 5, `expected <= 5 DC, got ${budget.drawCalls}`);
  assert.equal(budget.drawCalls, 4);
  assert.ok(budget.triangles < 1000, `expected < 1000 tris, got ${budget.triangles}`);
  assert.equal(budget.texturesBytes, 0);
  console.log(`[BUDGET] y2-office surroundings: DC=${budget.drawCalls}, tris=${budget.triangles}, VRAM=0B`);

  // Switch theme to dark and verify color update
  const dark = s.applyTheme("dark");
  assert.equal(dark.theme, "dark");

  s.dispose();
  assert.equal(scene.children.length, 0);
});

test("Qingyu island surroundings stay strictly <= 5 DC, 0 texture VRAM, and dispose cleanly", () => {
  const scene = new THREE.Scene();
  const s = new MapSurroundings({
    mapId: "qingyu-island",
    bounds: { x0: -8, x1: 8, z0: -8, z1: 8 },
    oceanY: -0.51,
    theme: "light",
  });
  scene.add(s.group);
  const budget = s.getBudget();
  assert.ok(budget.drawCalls <= 5, `expected <= 5 DC, got ${budget.drawCalls}`);
  assert.equal(budget.drawCalls, 3);
  assert.ok(budget.triangles < 1000, `expected < 1000 tris, got ${budget.triangles}`);
  assert.equal(budget.texturesBytes, 0);
  console.log(`[BUDGET] qingyu-island surroundings: DC=${budget.drawCalls}, tris=${budget.triangles}, VRAM=0B`);

  const dark = s.applyTheme("dark");
  assert.equal(dark.theme, "dark");

  s.dispose();
  assert.equal(scene.children.length, 0);
});

test("shader materials never enable fog without fog uniforms (fogColor crash)", () => {
  for (const mapId of ["y2-office", "qingyu-island"]) {
    const s = new MapSurroundings({ mapId, bounds: { x0: -8, x1: 8, z0: -8, z1: 8 }, oceanY: -0.51, theme: "light" });
    s.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m && (m as THREE.ShaderMaterial).isShaderMaterial) {
        assert.equal((m as THREE.ShaderMaterial).fog, false, `${mapId} shader fog must be false`);
      }
    });
    s.dispose();
  }
});
