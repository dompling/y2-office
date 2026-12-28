import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { CameraBlockerIndex } from "../client/src/engine/cameraBlockerIndex";
import {
  OCCLUSION_RULES,
  OcclusionFadeController,
  classifyOcclusionMesh,
} from "../client/src/engine/occlusionFade";

function makeWall(name: string, x: number, y: number, z: number, mat: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 0.3), mat);
  mesh.name = name;
  mesh.position.set(x, y, z);
  mesh.updateMatrixWorld(true);
  return mesh;
}

test("classifies all 6 obstacle categories accurately", () => {
  const m = (name: string) => new THREE.MeshStandardMaterial({ name });
  assert.equal(classifyOcclusionMesh(makeWall("wall_north", 0, 1, 0, m("Wall_Plaster"))), "wall");
  assert.equal(classifyOcclusionMesh(makeWall("partition", 0, 1, 0, m("MR_Glass_Black"))), "glass");
  assert.equal(classifyOcclusionMesh(makeWall("palm_canopy", 0, 1, 0, m("Foliage_Leaf"))), "foliage");
  assert.equal(classifyOcclusionMesh(makeWall("office_chair", 0, 1, 0, m("AR_Linen_Sage"))), "furniture");
  assert.equal(classifyOcclusionMesh(makeWall("stair_rail", 0, 1, 0, m("FU_Chrome"))), "stair");
  assert.equal(classifyOcclusionMesh(makeWall("second_floor_slab", 0, 3, 0, m("Concrete"))), "floorEdge");
});

test("WeakMap isolates cloned fade material without mutating shared original; restores on exit", () => {
  const shared = new THREE.MeshStandardMaterial({ name: "Wall_Shared", opacity: 1, transparent: false });
  const hitWall = makeWall("hit_wall", 0, 1, 2.5, shared);
  const otherWall = makeWall("other_wall", 10, 1, 2.5, shared);
  const index = new CameraBlockerIndex([hitWall, otherWall]);
  const ctrl = new OcclusionFadeController();

  const camPos = new THREE.Vector3(0, 1, 5);
  const targetPos = new THREE.Vector3(0, 1, 0);

  // Advance enough time past enterMs (50ms) and fade-in easing
  let now = 0;
  for (let i = 0; i < 20; i++) {
    now += 16.67;
    ctrl.update({ index, cameraPos: camPos, targetPos, dt: 1 / 60, nowMs: now, enabled: true });
  }

  // Original shared material MUST remain opaque & unmodified
  assert.equal(shared.transparent, false);
  assert.equal(shared.opacity, 1);
  assert.equal(shared.depthWrite, true);
  assert.equal(otherWall.material, shared);

  // Occluding mesh MUST use isolated fade clone
  assert.notEqual(hitWall.material, shared);
  const fadedMat = hitWall.material as THREE.MeshStandardMaterial;
  assert.equal(fadedMat.transparent, true);
  assert.equal(fadedMat.depthWrite, false);
  assert.equal(fadedMat.depthTest, true);
  assert.ok(fadedMat.opacity < 0.35 && fadedMat.opacity >= OCCLUSION_RULES.wall.targetAlpha - 0.01);
  assert.equal(hitWall.renderOrder, OCCLUSION_RULES.wall.renderOrder);

  // Move target clear of obstacle and let hysteresis + fade-out complete
  const clearTarget = new THREE.Vector3(10, 1, 10);
  for (let i = 0; i < 80; i++) {
    now += 16.67;
    ctrl.update({ index, cameraPos: camPos, targetPos: clearTarget, dt: 1 / 60, nowMs: now, enabled: true });
  }
  assert.equal(hitWall.material, shared);
  assert.equal(ctrl.getStats().activeFadedCount, 0);

  ctrl.dispose();
  hitWall.geometry.dispose();
  otherWall.geometry.dispose();
  shared.dispose();
});

test("hysteresis ignores single-frame blip without triggering fade", () => {
  const shared = new THREE.MeshStandardMaterial({ name: "Wall_Blip" });
  const wall = makeWall("blip_wall", 0, 1, 2.5, shared);
  const index = new CameraBlockerIndex([wall]);
  const ctrl = new OcclusionFadeController();

  // Single 16ms hit (< 50ms enterMs)
  ctrl.update({
    index,
    cameraPos: new THREE.Vector3(0, 1, 5),
    targetPos: new THREE.Vector3(0, 1, 0),
    dt: 0.016,
    nowMs: 100,
    enabled: true,
  });
  assert.equal(wall.material, shared);
  assert.equal(ctrl.getStats().activeFadedCount, 0);

  ctrl.dispose();
  wall.geometry.dispose();
  shared.dispose();
});

test("night mode reduces target alpha and dampens envMapIntensity", () => {
  const shared = new THREE.MeshStandardMaterial({ name: "Wall_Night", envMapIntensity: 1.0 });
  const wall = makeWall("night_wall", 0, 1, 2.5, shared);
  const index = new CameraBlockerIndex([wall]);
  const ctrl = new OcclusionFadeController();
  let now = 0;
  for (let i = 0; i < 40; i++) {
    now += 16.67;
    ctrl.update({
      index,
      cameraPos: new THREE.Vector3(0, 1, 5),
      targetPos: new THREE.Vector3(0, 1, 0),
      dt: 1 / 60,
      nowMs: now,
      enabled: true,
      isNight: true,
    });
  }
  const faded = wall.material as THREE.MeshStandardMaterial;
  const expected = OCCLUSION_RULES.wall.targetAlpha - OCCLUSION_RULES.wall.nightAlphaOffset;
  assert.ok(Math.abs(faded.opacity - expected) < 0.02, `expected ~${expected}, got ${faded.opacity}`);
  assert.ok(faded.envMapIntensity <= 0.3);
  ctrl.dispose();
  wall.geometry.dispose();
  shared.dispose();
});

test("mobile throttle caps detection at <= 8Hz (>= 125ms interval)", () => {
  const shared = new THREE.MeshStandardMaterial({ name: "Wall_Mobile" });
  const wall = makeWall("m_wall", 0, 1, 2.5, shared);
  const index = new CameraBlockerIndex([wall]);
  const ctrl = new OcclusionFadeController();
  // Simulate 1 second at 60fps with continuous movement
  for (let i = 0; i < 60; i++) {
    const t = i * (1000 / 60);
    ctrl.update({
      index,
      cameraPos: new THREE.Vector3(Math.sin(i * 0.2) * 0.5, 1, 5),
      targetPos: new THREE.Vector3(0, 1, 0),
      dt: 1 / 60,
      nowMs: t,
      enabled: true,
      isMobile: true,
    });
  }
  const stats = ctrl.getStats();
  assert.ok(stats.detectCount <= 8, `mobile detectCount should be <= 8Hz, got ${stats.detectCount}`);
  ctrl.dispose();
  wall.geometry.dispose();
  shared.dispose();
});

test("PC detection benchmark across 120-mesh BVH stays p95 <= 1.25ms", () => {
  const geo = new THREE.BoxGeometry(1.2, 2.6, 0.3);
  const mat = new THREE.MeshStandardMaterial({ name: "Bench_Wall" });
  const meshes: THREE.Mesh[] = [];
  for (let i = 0; i < 120; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set((i % 12) * 2.2 - 12, 1.3, Math.floor(i / 12) * 2.2 - 10);
    m.updateMatrixWorld(true);
    meshes.push(m);
  }
  const index = new CameraBlockerIndex(meshes);
  const ctrl = new OcclusionFadeController();
  const cam = new THREE.Vector3();
  const target = new THREE.Vector3();

  for (let i = 0; i < 300; i++) {
    const angle = i * 0.1;
    cam.set(Math.cos(angle) * 6, 3.2, Math.sin(angle) * 6);
    target.set(Math.cos(angle + 0.4) * 2, 1.0, Math.sin(angle + 0.4) * 2);
    ctrl.update({
      index,
      cameraPos: cam,
      targetPos: target,
      dt: 1 / 60,
      nowMs: i * 55, // trigger detection every step
      enabled: true,
      isMobile: false,
    });
  }
  const stats = ctrl.getStats();
  console.log(`[BENCHMARK] PC 300-frame BVH detect: count=${stats.detectCount}, last=${stats.lastDetectMs.toFixed(3)}ms, p95=${stats.p95DetectMs.toFixed(3)}ms`);
  assert.ok(stats.p95DetectMs <= 1.25, `PC p95 ${stats.p95DetectMs.toFixed(3)}ms exceeded 1.25ms`);
  ctrl.dispose();
  geo.dispose();
  mat.dispose();
});

test("dynamic hinged mesh changes force bounded recheck while camera/actor stationary",()=>{
 const shared=new THREE.MeshStandardMaterial({name:"door-panel"});
 const leaf=makeWall("door leaf",0,1,2.5,shared),other=makeWall("door other",10,1,2.5,shared);leaf.userData.dynamicDoor=true;other.userData.dynamicDoor=true;
 const index=new CameraBlockerIndex([]),ctrl=new OcclusionFadeController(),cameraPos=new THREE.Vector3(0,1,5),targetPos=new THREE.Vector3(0,1,0);
 const appendDynamicCandidates=(_o:THREE.Vector3,_d:THREE.Vector3,_l:number,out:THREE.Mesh[])=>out.push(leaf,other);
 let now=0,version=0;
 for(let i=0;i<30;i++)ctrl.update({index,cameraPos,targetPos,dt:1/60,nowMs:now+=1000/60,enabled:true,isMobile:true,appendDynamicCandidates,dynamicVersion:version} as Parameters<typeof ctrl.update>[0]);
 assert.notEqual(leaf.material,shared);assert.equal(other.material,shared);assert.ok((leaf.material as THREE.Material).opacity<.4);assert.equal(shared.opacity,1);
 const first=ctrl.getStats().detectCount;leaf.position.x=6;leaf.updateMatrixWorld(true);version++;
 for(let i=0;i<120;i++)ctrl.update({index,cameraPos,targetPos,dt:1/60,nowMs:now+=1000/60,enabled:true,isMobile:true,appendDynamicCandidates,dynamicVersion:version} as Parameters<typeof ctrl.update>[0]);
 assert.equal(leaf.material,shared);assert.equal(ctrl.getStats().detectCount,first+1);ctrl.dispose();
});
