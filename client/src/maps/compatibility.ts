import type { OfficeMapPlugin } from "./types";
import { validateMapArtDirection } from "../engine/mapArtDirection";
const supported=new Set(["building","physics","navigation","two-floor","hotspots"]);
const finite=(...values:number[])=>values.every(Number.isFinite);
export function mapCompatibility(map:OfficeMapPlugin):string|null{
  if(map.schemaVersion!==1||map.engineVersion!==1) return "Unsupported map schema/engine version";
  if(map.coordinates!=="metre-y-up-forward-z")return "Unsupported map coordinate convention";
  if(!map.id||!map.modelAsset?.id||!map.modelAsset.required||map.modelAsset.kind!=="glb")return "Map building resource required";
  if(!map.requiredCapabilities?.every(c=>supported.has(c)))return "Unsupported required map capability";
  if(!Number.isInteger(map.floors)||map.floors<1||map.floors>2||
     !finite(map.floorHeight)||map.floorHeight<=0) return "Invalid map floors";
  const b=map.bounds;
  if(!b||!finite(b.x0,b.x1,b.z0,b.z1)||b.x0>=b.x1||b.z0>=b.z1)return "Invalid map bounds";
  const p=map.spawn;
  if(!p||!finite(p.x,p.z,p.yaw)||p.floor<0||p.floor>=map.floors||
     p.x<b.x0||p.x>b.x1||p.z<b.z0||p.z>b.z1)return "Invalid spawn anchor";
  if(map.floors===2&&(!map.stair||!map.requiredCapabilities.includes("two-floor")))return "Two-floor map requires stair navigation";
  if(!map.stations||!Array.isArray(map.colliders)||!Array.isArray(map.circles)||!Array.isArray(map.zones)||!Array.isArray(map.hotspots)||!Array.isArray(map.nodeGroups)||!Array.isArray(map.sceneObjects))return "Missing map navigation/object manifest";
  for(const c of map.colliders) if(!finite(c.x0,c.x1,c.z0,c.z1,c.floor)||c.x0>c.x1||c.z0>c.z1||c.floor<0||c.floor>=map.floors)return "Invalid collider";
  for(const h of map.hotspots) if(!h.id||!finite(h.x,h.y,h.z,h.w,h.h,h.d,h.floor)||h.w<=0||h.h<=0||h.d<=0||h.floor<0||h.floor>=map.floors)return "Invalid interaction anchor";
  if(new Set(map.nodeGroups.map(g=>g.id)).size!==map.nodeGroups.length)return "Duplicate node addresses";
  return validateMapArtDirection(map.artDirection);
}
