// Map plugin registry. Add a new map by writing a plugin file in this
// folder (see types.ts for the template) and listing it here — the
// in-scene 地图 switcher picks it up automatically.
import type { OfficeMapPlugin } from "./types";
import { y2OfficeMap } from "./y2Office";
import { qingyuIslandMap } from "./qingyuIsland";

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

export const MAP_PLUGINS: OfficeMapPlugin[] = [y2OfficeMap, qingyuIslandMap];

export const DEFAULT_MAP_ID = y2OfficeMap.id;

const MAP_KEY = "y2-office-map-plugin";

export function getMapPlugin(id: string | null | undefined): OfficeMapPlugin {
  return MAP_PLUGINS.find((m) => m.id === id) ?? y2OfficeMap;
}

export function loadSavedMapId(): string {
  try {
    const saved = window.localStorage.getItem(MAP_KEY);
    if (saved && MAP_PLUGINS.some((m) => m.id === saved)) return saved;
  } catch {
    // Storage unavailable: fall back to the default map.
  }
  return DEFAULT_MAP_ID;
}

export function saveMapId(id: string) {
  try {
    window.localStorage.setItem(MAP_KEY, id);
  } catch {
    // Storage unavailable: the choice just won't persist.
  }
}
