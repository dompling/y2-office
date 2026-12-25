import type { MapStation, StationAction } from "../maps/types";

/** Scenic destinations may be members of a leisure pool without offering a
 * real seat. Island rest needs an authored, validated supported pose and a
 * navigable access anchor. Keep existing pose semantics on other maps. */
export function supportedStationAction(
  mapId:string, action:StationAction, station?:MapStation|null,
):StationAction{
  if(mapId!=="qingyu-island"||action==="stand")return action;
  // Saved pre-calibration rest/coffee/meeting (and stale work poses)
  // must not recreate seats on bare ground. A later real furniture
  // station must explicitly support the same action and authored access.
  return station?.action===action&&station.seatApproach!==undefined&&
    (action!=="rest"||station.restPose!==undefined) ? action : "stand";
}
