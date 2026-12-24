import * as THREE from "three";
/** Trusted, data-only material override, scoped to the map building bundle.
 * Keep the original textures, alpha/side and topology; never tint characters,
 * hide geometry or change shader passes to stylize the room. */
export interface MapMaterialRule {
  prefix:string;
  /** sRGB tint for untextured surfaces. */
  color?:number;
  /** Linear RGB gain for textured surfaces, retaining the original image. */
  gain?:readonly [number,number,number];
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
      (r.roughness!==undefined&&!unit(r.roughness))||(r.metalness!==undefined&&!unit(r.metalness)))return "Invalid map art material rule";
  }
  return null;
}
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
      if(rule.roughness!==undefined)m.roughness=rule.roughness;
      if(rule.metalness!==undefined)m.metalness=rule.metalness;
      changed++;
    }
  });
  return {id:profile.id,changed,matched:[...matched].sort()};
}
