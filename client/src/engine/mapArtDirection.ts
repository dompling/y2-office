import * as THREE from "three";
import { applyFurniture,validateFurniture,type FurnitureProfile } from "./mapFurniture";
/** Trusted, data-only material override, scoped to the map building bundle.
 * Keep the original textures, alpha/side and topology; never tint characters,
 * hide geometry or change shader passes to stylize the room. */
export interface MapMaterialRule {
  prefix:string;
  /** sRGB tint for untextured surfaces. */
  color?:number;
  /** Linear RGB gain for textured surfaces, retaining the original image. */
  gain?:readonly [number,number,number];
  /** Optional bounded linear-space grade of the existing diffuse sample.
   * No replacement texture, texture copy, UV change, or extra pass. */
  mapTone?:Readonly<{lift:number;desaturate:number;wash:number;neutralBase?:boolean}>;
  /** Minimum matte contribution, preserving the source roughness map. */
  roughnessLift?:number;
  roughness?:number;
  metalness?:number;
}
/** Optional map-scoped HUD colors. Defaults preserve the other maps' existing UI. */
export interface MapHudPalette {
  button:string;hover:string;panel:string;active:string;activeInk:string;
  focus:string;ink:string;notice:string;link:string;
}
export const DEFAULT_MAP_HUD_PALETTE:Readonly<MapHudPalette>={
  button:"#264b3e",hover:"#386350",panel:"#173a30",active:"#e9c46a",activeInk:"#2b2110",
  focus:"#f4d47c",ink:"#213c34",notice:"#e9e9d9",link:"#17453a",
};
export interface MapArtDirection {
  id:string;
  materials:readonly MapMaterialRule[];
  hudPalette?:Readonly<MapHudPalette>;
  furniture?:FurnitureProfile;
}
export function mapHudPalette(profile:MapArtDirection|undefined):Readonly<MapHudPalette>{
  return profile?.hudPalette??DEFAULT_MAP_HUD_PALETTE;
}
export function validateMapArtDirection(profile:MapArtDirection|undefined):string|null {
  if(!profile)return null;
  if(!profile.id||!Array.isArray(profile.materials)||profile.materials.length>128)return "Invalid map art direction";
  if(profile.hudPalette&&Object.keys(DEFAULT_MAP_HUD_PALETTE).some(key=>
    !/^#[0-9a-f]{6}$/i.test(profile.hudPalette![key as keyof MapHudPalette])))return "Invalid map HUD palette";
  const unit=(n:number)=>Number.isFinite(n)&&n>=0&&n<=1;
  if(new Set(profile.materials.map(r=>r.prefix)).size!==profile.materials.length)return "Duplicate map art material prefix";
  for(const r of profile.materials){
    if(!r.prefix||(r.color!==undefined&&(!Number.isInteger(r.color)||r.color<0||r.color>0xffffff))||
      (r.gain!==undefined&&(!Array.isArray(r.gain)||r.gain.length!==3||r.gain.some((n:number)=>!Number.isFinite(n)||n<.5||n>1.5)))||
      (r.mapTone!==undefined&&(!unit(r.mapTone.lift)||!unit(r.mapTone.desaturate)||!unit(r.mapTone.wash)||r.mapTone.wash>.24||
        (r.mapTone.neutralBase!==undefined&&typeof r.mapTone.neutralBase!=="boolean")))||
      (r.roughnessLift!==undefined&&!unit(r.roughnessLift))||
      (r.roughness!==undefined&&!unit(r.roughness))||(r.metalness!==undefined&&!unit(r.metalness)))return "Invalid map art material rule";
  }
  return validateFurniture(profile.furniture);
}
/** Keep the original PBR sampling and UV/normal/roughness channels; only
 * grade the already sampled diffuse RGB in linear space. Cache key includes
 * the grade so differently styled materials cannot share a wrong program. */
function applyMapTone(m:THREE.MeshStandardMaterial,rule:MapMaterialRule){
  const tone=m.map?rule.mapTone:undefined;
  const roughLift=rule.roughnessLift;
  if(!tone&&roughLift===undefined)return;
  const fmt=(v:number)=>v.toFixed(4);
  if(tone?.neutralBase)m.color.setRGB(1,1,1);
  const origCompile=m.onBeforeCompile;
  const origKey=m.customProgramCacheKey();
  m.onBeforeCompile=(shader,renderer)=>{
    origCompile.call(m,shader,renderer);
    if(tone)shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",`#include <map_fragment>
      vec3 toneRGB=clamp(diffuseColor.rgb,vec3(0.),vec3(1.));
      float toneLuma=dot(toneRGB,vec3(.2126,.7152,.0722));
      toneRGB=mix(toneRGB,vec3(toneLuma),${fmt(tone.desaturate)});
      toneRGB=mix(toneRGB,sqrt(toneRGB),${fmt(tone.lift)});
      diffuseColor.rgb=mix(toneRGB,vec3(1.),${fmt(tone.wash)});`);
    if(roughLift!==undefined)shader.fragmentShader=shader.fragmentShader.replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,1.,${fmt(roughLift)});`);
  };
  m.customProgramCacheKey=()=>origKey+JSON.stringify([tone,roughLift]);
  m.needsUpdate=true;
}
export function applyMapFurniture(root:THREE.Object3D,profile:MapArtDirection|undefined){return applyFurniture(root,profile?.furniture);}
export function applyMapArtDirection(root:THREE.Object3D,profile:MapArtDirection|undefined){
  if(!profile)return {id:"original",changed:0,matched:[] as string[]};
  const issue=validateMapArtDirection(profile);
  if(issue)throw new Error(issue);
  const seen=new Set<THREE.Material>(),matched=new Set<string>();let changed=0;
  root.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    for(const m of Array.isArray(o.material)?o.material:[o.material]){
      if(seen.has(m))continue;
      seen.add(m);
      if(!(m instanceof THREE.MeshStandardMaterial)||m.transparent||m.alphaTest>0)continue;
      const rule=profile.materials.find(r=>m.name.startsWith(r.prefix));
      if(!rule)continue;
      matched.add(rule.prefix);
      if(m.map){if(rule.gain){m.color.r*=rule.gain[0];m.color.g*=rule.gain[1];m.color.b*=rule.gain[2];}}
      else if(rule.color!==undefined)m.color.setHex(rule.color);
      applyMapTone(m,rule);
      if(rule.roughness!==undefined)m.roughness=rule.roughness;
      if(rule.metalness!==undefined)m.metalness=rule.metalness;
      changed++;
    }
  });
  return {id:profile.id,changed,matched:[...matched].sort()};
}
