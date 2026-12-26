import { studioMap } from "./studio";
// Map plugin registry. Add a new map by writing a plugin file in this
// folder (see types.ts for the template) and listing it here — the
// in-scene 地图 switcher picks it up automatically.
import type { OfficeMapPlugin } from "./types";
import { y2OfficeMap } from "./y2Office";
import { qingyuIslandMap } from "./qingyuIsland";
import { lumenStationMap } from "./lumenStation";
import { mapCompatibility } from "./compatibility";

export type { OfficeMapPlugin } from "./types";
export type {
  MapStation,
  MapCollider,
  MapCircleCollider,
  MapZone,
  MapHotspot,
  MapStair,
  StationAction,
} from "./types";

const candidates:OfficeMapPlugin[]=[y2OfficeMap,qingyuIslandMap,lumenStationMap,studioMap];
export const mapDiagnostics=candidates.flatMap(m=>{const reason=mapCompatibility(m);return reason?[{id:m.id,reason}]:[]});
export const MAP_PLUGINS: OfficeMapPlugin[] = candidates.filter(m=>!mapCompatibility(m));
if(!MAP_PLUGINS.length)throw new Error("No compatible map plugins");

export const DEFAULT_MAP_ID = MAP_PLUGINS[0]!.id;
let mapFallbackReason:string|null=null;
export function getMapFallbackReason(){return mapFallbackReason;}

const MAP_KEY = "y2-office-map-plugin";

export function getMapPlugin(id: string | null | undefined): OfficeMapPlugin {
  return MAP_PLUGINS.find((m) => m.id === id) ?? MAP_PLUGINS[0]!;
}

export function loadSavedMapId(): string {
  try {
    const saved = window.localStorage.getItem(MAP_KEY);
    if (saved && MAP_PLUGINS.some((m) => m.id === saved)) return saved;
    if(saved)mapFallbackReason=mapDiagnostics.find(m=>m.id===saved)?.reason??"Saved map plugin is unavailable";
  } catch {
    // Storage unavailable: fall back to the default map.
  }
  return DEFAULT_MAP_ID;
}

export function saveMapId(id: string) {
  if(!MAP_PLUGINS.some(m=>m.id===id))return;
  mapFallbackReason=null;
  try {
    window.localStorage.setItem(MAP_KEY, id);
  } catch {
    // Storage unavailable: the choice just won't persist.
  }
}
