import {compileParcel} from "../domain/compile";
import {createNavigation} from "./navigation";

// Explicit opt-in for isolated previews. Do not register empty land as a
// legacy map or invent office station IDs. No writes to storage or the SDK.
export function prepareParcel(enabled:boolean,snapshot:Parameters<typeof compileParcel>[0]){
  if(!enabled)return null;
  const parcel=compileParcel(snapshot);
  const colliders=parcel.solids.filter(s=>s.bottom<parcel.levels[s.floor]!.y+1.8);
  const navigation=createNavigation({bounds:parcel.bounds,colliders,circles:[]});
  return {parcel,navigation};
}
