import * as THREE from "three";
import type { CameraBlockerIndex } from "./cameraBlockerIndex";

export type OcclusionCategory =
  | "wall"
  | "glass"
  | "foliage"
  | "furniture"
  | "stair"
  | "floorEdge";

export interface OcclusionRule {
  /** Target opacity while occluding the controlled actor (day mode). */
  targetAlpha: number;
  /** Additional opacity reduction applied in night/dark mode. */
  nightAlphaOffset: number;
  /** Hysteresis before starting fade-in (ms). */
  enterMs: number;
  /** Hysteresis before restoring back to opaque (ms). */
  exitMs: number;
  /** Exponential damping rate for fade-in (higher = faster). */
  fadeInRate: number;
  /** Exponential damping rate for fade-out. */
  fadeOutRate: number;
  /** Render order assigned while faded. */
  renderOrder: number;
  /** Lower = higher priority. */
  priority: number;
}

export const OCCLUSION_RULES: Readonly<Record<OcclusionCategory, OcclusionRule>> = {
  wall:      { targetAlpha: 0.18, nightAlphaOffset: 0.04, enterMs: 50, exitMs: 220, fadeInRate: 18, fadeOutRate: 10, renderOrder: 2, priority: 0 },
  glass:     { targetAlpha: 0.12, nightAlphaOffset: 0.02, enterMs: 40, exitMs: 180, fadeInRate: 20, fadeOutRate: 12, renderOrder: 3, priority: 0 },
  foliage:   { targetAlpha: 0.22, nightAlphaOffset: 0.02, enterMs: 60, exitMs: 240, fadeInRate: 16, fadeOutRate: 9,  renderOrder: 2, priority: 1 },
  furniture: { targetAlpha: 0.32, nightAlphaOffset: 0.04, enterMs: 60, exitMs: 200, fadeInRate: 18, fadeOutRate: 10, renderOrder: 2, priority: 1 },
  stair:     { targetAlpha: 0.26, nightAlphaOffset: 0.04, enterMs: 50, exitMs: 200, fadeInRate: 20, fadeOutRate: 10, renderOrder: 2, priority: 0 },
  floorEdge: { targetAlpha: 0.20, nightAlphaOffset: 0.04, enterMs: 60, exitMs: 240, fadeInRate: 17, fadeOutRate: 9,  renderOrder: 2, priority: 0 },
};

export function classifyOcclusionMesh(mesh: THREE.Mesh): OcclusionCategory {
  const matName = Array.isArray(mesh.material)
    ? mesh.material.map((m) => m.name).join(" ")
    : mesh.material?.name ?? "";
  const label = `${mesh.name} ${matName}`.toLowerCase();
  if (/glass|window|lantern/.test(label)) return "glass";
  if (/stair|rail|balustrade|handrail|step|tread/.test(label)) return "stair";
  if (/slab|mezzanine|floor_edge|ceiling|upper_floor|second_floor/.test(label)) return "floorEdge";
  if (/tree|leaf|leaves|foliage|palm|bush|canopy|plant|hedge/.test(label)) return "foliage";
  if (/chair|desk|table|sofa|lounger|umbrella|cabinet|counter|bench|shelf|furniture/.test(label)) return "furniture";
  return "wall";
}

interface MeshFadeState {
  mesh: THREE.Mesh;
  category: OcclusionCategory;
  originalMaterial: THREE.Material | THREE.Material[];
  originalRenderOrder: number;
  fadeApplied: boolean;
  hitLastCheck: boolean;
  enterAccumMs: number;
  exitAccumMs: number;
  active: boolean;
  alpha: number;
}

export interface OcclusionUpdateParams {
  index: CameraBlockerIndex | undefined;
  cameraPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  dt: number;
  nowMs: number;
  enabled: boolean;
  isNight?: boolean;
  isMobile?: boolean;
  /** Small dynamic source (hinged door leaves only); shares the existing
   * detection interval and exact ray rather than creating another sampler. */
  dynamicVersion?:number;
  profileDetection?:boolean;
  appendDynamicCandidates?:(origin:THREE.Vector3,direction:THREE.Vector3,distance:number,out:THREE.Mesh[])=>unknown;
  expandDynamicHit?:(mesh:THREE.Mesh,out:Set<THREE.Mesh>)=>void;
}

export interface OcclusionStats {
  lastDetectMs: number;
  detectCount: number;
  skippedCount: number;
  activeFadedCount: number;
  sampleCount:number;
  lastDetectAt:number;
  p95DetectMs: number;
}

const DEFAULT_PC_INTERVAL_MS = 50;      // <= 20 Hz
const DEFAULT_MOBILE_INTERVAL_MS = 125; // <= 8 Hz
const MOVE_EPSILON_SQ = 0.03 * 0.03;    // 3 cm trigger threshold
const RESTORE_ALPHA = 0.995;

/** Fixed-camera occlusion controller.
 * - Never modifies camera FOV, distance, or position.
 * - Clones materials lazily via WeakMap so shared originals are never mutated.
 * - Uses pooled scratch objects and throttled BVH queries to keep PC p95 <= 1.25ms
 *   and mobile detection <= 8Hz. */
export class OcclusionFadeController {
  private readonly fadeMatCache = new WeakMap<THREE.Material, THREE.Material>();
  private readonly dynamicFadeCache=new WeakMap<THREE.Mesh,WeakMap<THREE.Material,THREE.Material>>();
  private readonly ownedCopies = new Set<THREE.Material>();
  private readonly states = new Map<THREE.Mesh, MeshFadeState>();
  private readonly currentHits = new Set<THREE.Mesh>();

  // Zero-allocation scratch pool
  private readonly _dir = new THREE.Vector3();
  private readonly _candidates: THREE.Mesh[] = [];
  private readonly _hits: THREE.Intersection[] = [];
  private readonly _raycaster = new THREE.Raycaster();
  private readonly _lastCam = new THREE.Vector3(Infinity, Infinity, Infinity);
  private readonly _lastTarget = new THREE.Vector3(Infinity, Infinity, Infinity);

  private lastDetectTimeMs = -Infinity;
  private lastDynamicVersion:number|undefined;
  private lastSegments:{staticBroad:number;dynamicBroad:number;exactAndState:number;total:number}|null=null;
  private lastDetectMs = 0;
  private detectCount = 0;
  private skippedCount = 0;
  private readonly sampleRing = new Float64Array(300);
  private sampleIdx = 0;
  private sampleLen = 0;

  private getFadeCopy(src: THREE.Material, isNight: boolean,mesh:THREE.Mesh): THREE.Material {
    let cache=this.fadeMatCache;
    // Multiple moving leaves may share source material but have different
    // fade/hysteresis states. Isolate only the new dynamic source.
    if(mesh.userData.dynamicDoor===true){let owned=this.dynamicFadeCache.get(mesh);if(!owned){owned=new WeakMap();this.dynamicFadeCache.set(mesh,owned);}cache=owned;}
    let copy = cache.get(src);
    if (!copy) {
      copy = src.clone();
      copy.transparent = true;
      copy.depthWrite = false;
      copy.depthTest = true;
      copy.alphaToCoverage = false;
      copy.needsUpdate = true;
      cache.set(src, copy);
      this.ownedCopies.add(copy);
    }
    const std = copy as THREE.MeshStandardMaterial;
    const origStd = src as THREE.MeshStandardMaterial;
    if (typeof origStd.envMapIntensity === "number") {
      std.envMapIntensity = isNight ? Math.min(origStd.envMapIntensity, 0.3) : origStd.envMapIntensity * 0.6;
    }
    return copy;
  }

  private ensureState(mesh: THREE.Mesh): MeshFadeState {
    let st = this.states.get(mesh);
    if (!st) {
      st = {
        mesh,
        category: classifyOcclusionMesh(mesh),
        originalMaterial: mesh.material,
        originalRenderOrder: mesh.renderOrder,
        fadeApplied: false,
        hitLastCheck: false,
        enterAccumMs: 0,
        exitAccumMs: 0,
        active: false,
        alpha: 1,
      };
      this.states.set(mesh, st);
    }
    return st;
  }

  private applyAlpha(st: MeshFadeState, alpha: number, isNight: boolean) {
    const rule = OCCLUSION_RULES[st.category];
    if (!st.fadeApplied) {
      st.mesh.material = Array.isArray(st.originalMaterial)
        ? st.originalMaterial.map((m) => this.getFadeCopy(m, isNight,st.mesh))
        : this.getFadeCopy(st.originalMaterial, isNight,st.mesh);
      st.mesh.renderOrder = rule.renderOrder;
      st.fadeApplied = true;
    }
    const mats = st.mesh.material;
    const orig = st.originalMaterial;
    if (Array.isArray(mats) && Array.isArray(orig)) {
      for (let i = 0; i < mats.length; i++) {
        const mat = mats[i];
        if (!mat) continue;
        mat.opacity = (orig[i]?.opacity ?? 1) * alpha;
      }
    } else if (!Array.isArray(mats) && !Array.isArray(orig)) {
      mats.opacity = (orig?.opacity ?? 1) * alpha;
    }
  }

  private restoreMesh(st: MeshFadeState) {
    if (st.fadeApplied) {
      st.mesh.material = st.originalMaterial;
      st.mesh.renderOrder = st.originalRenderOrder;
      st.fadeApplied = false;
    }
    st.alpha = 1;
    st.active = false;
  }

  private recordDetectMs(ms: number) {
    this.lastDetectMs = ms;
    this.detectCount++;
    this.sampleRing[this.sampleIdx] = ms;
    this.sampleIdx = (this.sampleIdx + 1) % this.sampleRing.length;
    if (this.sampleLen < this.sampleRing.length) this.sampleLen++;
  }

  private computeP95(): number {
    if (this.sampleLen === 0) return 0;
    const copy = Array.from(this.sampleRing.subarray(0, this.sampleLen)).sort((a, b) => a - b);
    const idx = Math.min(copy.length - 1, Math.floor(copy.length * 0.95));
    return copy[idx] ?? 0;
  }

  update(params: OcclusionUpdateParams) {
    const { index, cameraPos, targetPos, dt, nowMs, enabled, isNight = false, isMobile = false } = params;
    const safeDtMs = Math.max(0, Math.min(200, (Number.isFinite(dt) ? dt : 0) * 1000));
    const safeDt = safeDtMs / 1000;

    if (!enabled || !index) {
      this.clear();
      return;
    }

    const minIntervalMs = isMobile ? DEFAULT_MOBILE_INTERVAL_MS : DEFAULT_PC_INTERVAL_MS;
    const moved =
      cameraPos.distanceToSquared(this._lastCam) > MOVE_EPSILON_SQ ||
      targetPos.distanceToSquared(this._lastTarget) > MOVE_EPSILON_SQ;
    const dynamicChanged=params.dynamicVersion!==this.lastDynamicVersion;
    const shouldDetect = (moved||dynamicChanged) && (nowMs - this.lastDetectTimeMs >= minIntervalMs);

    if (shouldDetect) {
      const t0 = performance.now();
      let staticEnd=t0,dynamicEnd=t0;
      this.lastDetectTimeMs = nowMs;
      this.lastDynamicVersion=params.dynamicVersion;
      this._lastCam.copy(cameraPos);
      this._lastTarget.copy(targetPos);

      this._dir.subVectors(targetPos, cameraPos);
      const dist = this._dir.length();
      this.currentHits.clear();

      if (dist > 0.05) {
        this._dir.multiplyScalar(1 / dist);
        index.candidatesInto(cameraPos, this._dir, dist - 0.08, this._candidates);
        if(params.profileDetection)staticEnd=performance.now();
        params.appendDynamicCandidates?.(cameraPos,this._dir,dist-.08,this._candidates);
        if(params.profileDetection)dynamicEnd=performance.now();
        if (this._candidates.length > 0) {
          this._raycaster.set(cameraPos, this._dir);
          this._raycaster.near = 0.05;
          this._raycaster.far = Math.max(0.05, dist - 0.08);
          this._hits.length = 0;
          this._raycaster.intersectObjects(this._candidates, false, this._hits);
          for (let i = 0; i < this._hits.length; i++) {
            const hit = this._hits[i];
            if (!hit) continue;
            const obj = hit.object;
            if (obj instanceof THREE.Mesh) {
              this.currentHits.add(obj);params.expandDynamicHit?.(obj,this.currentHits);
            }
          }
        }
      }

      for(const mesh of this.currentHits)this.ensureState(mesh).hitLastCheck=true;
      for (const st of this.states.values()) {
        if (!this.currentHits.has(st.mesh)) st.hitLastCheck = false;
      }
      const t1=performance.now();this.recordDetectMs(t1-t0);
      if(params.profileDetection)this.lastSegments={staticBroad:staticEnd-t0,dynamicBroad:dynamicEnd-staticEnd,exactAndState:t1-dynamicEnd,total:t1-t0};
    } else {
      this.skippedCount++;
    }

    // Smooth per-frame hysteresis & exponential alpha transition
    for (const [mesh, st] of this.states) {
      const rule = OCCLUSION_RULES[st.category];
      if (st.hitLastCheck) {
        st.enterAccumMs += safeDtMs;
        st.exitAccumMs = 0;
        if (!st.active && st.enterAccumMs >= rule.enterMs) st.active = true;
      } else {
        st.exitAccumMs += safeDtMs;
        st.enterAccumMs = 0;
        if (st.active && st.exitAccumMs >= rule.exitMs) st.active = false;
      }

      const targetAlpha = st.active
        ? Math.max(0.06, rule.targetAlpha - (isNight ? rule.nightAlphaOffset : 0))
        : 1;
      const rate = st.active ? rule.fadeInRate : rule.fadeOutRate;
      const nextAlpha = st.alpha + (targetAlpha - st.alpha) * (1 - Math.exp(-rate * safeDt));
      st.alpha = nextAlpha;

      if (st.alpha < RESTORE_ALPHA) {
        this.applyAlpha(st, st.alpha, isNight);
      } else if (!st.hitLastCheck && !st.active) {
        this.restoreMesh(st);
        this.states.delete(mesh);
      }
    }
  }

  clear() {
    for (const st of this.states.values()) this.restoreMesh(st);
    this.states.clear();
    this.currentHits.clear();
    this._lastCam.set(Infinity, Infinity, Infinity);
    this._lastTarget.set(Infinity, Infinity, Infinity);
    this.lastDetectTimeMs = -Infinity;
    this.lastDynamicVersion=undefined;
  }

  dispose() {
    this.clear();
    for (const copy of this.ownedCopies) copy.dispose();
    this.ownedCopies.clear();
  }

  getDetectionSegments(){return this.lastSegments;}

  getStats(): OcclusionStats {
    let activeFadedCount = 0;
    for (const st of this.states.values()) if (st.fadeApplied) activeFadedCount++;
    return {
      lastDetectMs: this.lastDetectMs,
      detectCount: this.detectCount,
      skippedCount: this.skippedCount,
      activeFadedCount,
      p95DetectMs: this.computeP95(),sampleCount:this.sampleLen,lastDetectAt:this.lastDetectTimeMs,
    };
  }
}
