import type { MapStation } from "../maps/types";
import { supportedStationAction } from "./stationPose";

/** An actual seat or dispenser is a claim. Scenic standing destinations
 * deliberately have no claim; ordinary characters can share any ground. */
export function exclusiveStation(mapId:string, station:MapStation):boolean {
  return !!(station.lounger||station.coffeePickup||station.gymActivity||station.seatApproach||
    supportedStationAction(mapId,station.action,station)!=="stand");
}

/** Duplicate-coordinate authored seats cannot be claimed twice, even with
 * different IDs. Two ordinary walk/stand destinations never conflict. */
export function stationsConflict(mapId:string, a:MapStation, b:MapStation):boolean {
  return exclusiveStation(mapId,a)&&exclusiveStation(mapId,b)&&a.floor===b.floor&&
    (a.id===b.id||Math.hypot(a.x-b.x,a.z-b.z)<.5);
}
