import * as THREE from "three";
import { getThemeAtmosphere, type SceneTheme } from "./themeAtmosphere";

export interface SurroundingsBounds {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface SurroundingsBudget {
  drawCalls: number;
  triangles: number;
  texturesBytes: number;
}

export interface SurroundingsOptions {
  mapId: string;
  bounds: SurroundingsBounds;
  oceanY?: number;
  theme: SceneTheme;
}

const SKY_VERT = `
varying vec3 vWorldDir;
void main() {
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = `
uniform vec3 uTopColor;
uniform vec3 uHorizonColor;
uniform vec3 uBottomColor;
varying vec3 vWorldDir;
void main() {
  float h = clamp(vWorldDir.y, -1.0, 1.0);
  vec3 col = h >= 0.0
    ? mix(uHorizonColor, uTopColor, pow(h, 0.65))
    : mix(uHorizonColor, uBottomColor, pow(-h, 0.55));
  gl_FragColor = vec4(col, 1.0);
}
`;

const WATER_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const WATER_FRAG = `
uniform vec3 uInnerColor;
uniform vec3 uOuterColor;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  float r = length(vUv - vec2(0.5)) * 2.0;
  float t = smoothstep(0.08, 0.96, r);
  vec3 col = mix(uInnerColor, uOuterColor, t);
  float alpha = uOpacity * (1.0 - smoothstep(0.88, 1.0, r));
  gl_FragColor = vec4(col, alpha);
}
`;

/** Builds a single-draw-call rectangular perimeter trim ring (4 bars merged). */
function createTrimFrameGeometry(width: number, depth: number, thickness: number, height: number): THREE.BufferGeometry {
  const hw = width / 2;
  const hd = depth / 2;
  const t = thickness;
  const y0 = 0;
  const y1 = height;
  const boxes: [number, number, number, number][] = [
    [-hw - t, hw + t, hd, hd + t],     // north
    [-hw - t, hw + t, -hd - t, -hd],   // south
    [-hw - t, -hw, -hd, hd],           // west
    [hw, hw + t, -hd, hd],             // east
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const pushQuad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    n: [number, number, number],
  ) => {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < 6; i++) normals.push(...n);
  };
  for (const [x0, x1, z0, z1] of boxes) {
    // top
    pushQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]);
    // outer faces
    pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
    pushQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]);
    pushQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
    pushQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

function countGeometryTriangles(geo: THREE.BufferGeometry): number {
  if (geo.index) return Math.floor(geo.index.count / 3);
  const pos = geo.getAttribute("position");
  return pos ? Math.floor(pos.count / 3) : 0;
}

/** Lightweight procedural Phase-1 surroundings for God View & third-person.
 * - Zero GLB downloads, zero textures (0 B VRAM).
 * - Strictly <= 4 Draw Calls per map (budget cap <= 5).
 * - Clean day/night uniform updates and full dispose(). */
export class MapSurroundings {
  readonly group = new THREE.Group();
  readonly mapId: string;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly skyUniforms: {
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uBottomColor: { value: THREE.Color };
  };
  private waterUniforms?: {
    uInnerColor: { value: THREE.Color };
    uOuterColor: { value: THREE.Color };
    uOpacity: { value: number };
  };
  private plinthMat?: THREE.MeshStandardMaterial;
  private stepMat?: THREE.MeshStandardMaterial;
  private trimMat?: THREE.MeshStandardMaterial;
  private readonly budget: SurroundingsBudget;

  constructor(options: SurroundingsOptions) {
    this.mapId = options.mapId;
    this.group.name = `map-surroundings-${options.mapId}`;
    const atm = getThemeAtmosphere(options.mapId, options.theme);

    let drawCalls = 0;
    let triangles = 0;

    // 1. Procedural gradient sky dome (1 DC, visible in both God View and third-person)
    const skyGeo = new THREE.SphereGeometry(95, 24, 12);
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color(atm.skyTop) },
      uHorizonColor: { value: new THREE.Color(atm.skyHorizon) },
      uBottomColor: { value: new THREE.Color(atm.skyBottom) },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.name = "surroundings-sky-dome";
    skyMesh.renderOrder = -10;
    this.group.add(skyMesh);
    this.geometries.push(skyGeo);
    this.materials.push(skyMat);
    drawCalls++;
    triangles += countGeometryTriangles(skyGeo);

    if (options.mapId === "qingyu-island") {
      // Island: extended sea disc (1 DC) + shallow shore ring (1 DC) => total 3 DC
      const seaY = options.oceanY ?? -0.51;
      const waterGeo = new THREE.CircleGeometry(92, 48);
      this.waterUniforms = {
        uInnerColor: { value: new THREE.Color(atm.waterInner) },
        uOuterColor: { value: new THREE.Color(atm.waterOuter) },
        uOpacity: { value: 1.0 },
      };
      const waterMat = new THREE.ShaderMaterial({
        uniforms: this.waterUniforms,
        vertexShader: WATER_VERT,
        fragmentShader: WATER_FRAG,
        transparent: false,
        depthWrite: true,
        // ShaderMaterial without fog uniforms crashes renderer (fogColor).
        fog: false,
      });
      const seaMesh = new THREE.Mesh(waterGeo, waterMat);
      seaMesh.name = "surroundings-island-sea";
      seaMesh.rotation.x = -Math.PI / 2;
      seaMesh.position.y = seaY - 0.02;
      this.group.add(seaMesh);
      this.geometries.push(waterGeo);
      this.materials.push(waterMat);
      drawCalls++;
      triangles += countGeometryTriangles(waterGeo);

      const shoreGeo = new THREE.RingGeometry(6.4, 13.5, 48);
      const shoreMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(atm.waterInner),
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        fog: true,
      });
      const shoreMesh = new THREE.Mesh(shoreGeo, shoreMat);
      shoreMesh.name = "surroundings-island-shore-ring";
      shoreMesh.rotation.x = -Math.PI / 2;
      shoreMesh.position.y = seaY + 0.015;
      shoreMesh.renderOrder = 0;
      this.group.add(shoreMesh);
      this.geometries.push(shoreGeo);
      this.materials.push(shoreMat);
      drawCalls++;
      triangles += countGeometryTriangles(shoreGeo);
    } else {
      // Y2 Office: architectural diorama stone plinth (1 DC) + step apron (1 DC) + brass trim frame (1 DC) => total 4 DC
      const cx = (options.bounds.x0 + options.bounds.x1) / 2;
      const cz = (options.bounds.z0 + options.bounds.z1) / 2;
      const w = Math.max(8, options.bounds.x1 - options.bounds.x0) + 1.8;
      const d = Math.max(8, options.bounds.z1 - options.bounds.z0) + 1.8;

      const plinthGeo = new THREE.BoxGeometry(w, 0.36, d);
      this.plinthMat = new THREE.MeshStandardMaterial({
        name: "Surroundings_Plinth_Emerald",
        color: atm.plinthColor,
        roughness: 0.78,
        metalness: 0.05,
      });
      const plinth = new THREE.Mesh(plinthGeo, this.plinthMat);
      plinth.name = "surroundings-office-plinth";
      plinth.position.set(cx, -0.22, cz);
      plinth.receiveShadow = true;
      this.group.add(plinth);
      this.geometries.push(plinthGeo);
      this.materials.push(this.plinthMat);
      drawCalls++;
      triangles += countGeometryTriangles(plinthGeo);

      const stepGeo = new THREE.BoxGeometry(w + 1.6, 0.16, d + 1.6);
      this.stepMat = new THREE.MeshStandardMaterial({
        name: "Surroundings_Step_Stone",
        color: atm.plinthStepColor,
        roughness: 0.62,
        metalness: 0.0,
      });
      const step = new THREE.Mesh(stepGeo, this.stepMat);
      step.name = "surroundings-office-step";
      step.position.set(cx, -0.46, cz);
      step.receiveShadow = true;
      this.group.add(step);
      this.geometries.push(stepGeo);
      this.materials.push(this.stepMat);
      drawCalls++;
      triangles += countGeometryTriangles(stepGeo);

      const trimGeo = createTrimFrameGeometry(w, d, 0.06, 0.06);
      this.trimMat = new THREE.MeshStandardMaterial({
        name: "Surroundings_Brass_Trim",
        color: atm.brassTrimColor,
        roughness: 0.24,
        metalness: 0.92,
      });
      const trim = new THREE.Mesh(trimGeo, this.trimMat);
      trim.name = "surroundings-office-brass-trim";
      trim.position.set(cx, -0.07, cz);
      this.group.add(trim);
      this.geometries.push(trimGeo);
      this.materials.push(this.trimMat);
      drawCalls++;
      triangles += countGeometryTriangles(trimGeo);
    }

    this.budget = { drawCalls, triangles, texturesBytes: 0 };
  }

  /** The decorative pedestal/outer sea is not an authored collision
   * surface. Hide it during a bottom inspection, not the actual building. */
  setUnderView(under:boolean) {
    for(const child of this.group.children)if(child.name!=="surroundings-sky-dome")child.visible=!under;
  }

  applyTheme(theme: SceneTheme) {
    const atm = getThemeAtmosphere(this.mapId, theme);
    this.skyUniforms.uTopColor.value.setHex(atm.skyTop);
    this.skyUniforms.uHorizonColor.value.setHex(atm.skyHorizon);
    this.skyUniforms.uBottomColor.value.setHex(atm.skyBottom);
    if (this.waterUniforms) {
      this.waterUniforms.uInnerColor.value.setHex(atm.waterInner);
      this.waterUniforms.uOuterColor.value.setHex(atm.waterOuter);
    }
    if (this.plinthMat) this.plinthMat.color.setHex(atm.plinthColor);
    if (this.stepMat) this.stepMat.color.setHex(atm.plinthStepColor);
    if (this.trimMat) this.trimMat.color.setHex(atm.brassTrimColor);
    return atm;
  }

  getBudget(): Readonly<SurroundingsBudget> {
    return this.budget;
  }

  dispose() {
    if (this.group.parent) this.group.parent.remove(this.group);
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
  }
}
