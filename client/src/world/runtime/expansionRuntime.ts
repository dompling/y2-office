import {expandedMap} from "./expansionMap";
import type {OfficeMapPlugin} from "../../maps/types";
import {expansionFence,validateExpansion,type CompiledExpansion,type ExpansionSnapshot} from "../../../../server/src/world/expansion";
export type ExpansionDelivery={revision:number;active:ExpansionSnapshot|null};
export type PreparedExpansion={revision:number;map:OfficeMapPlugin;compiled:CompiledExpansion|null};
/** Trusted host may deliver only the committed snapshot, never a draft or
 * arbitrary model. Geometry certification remains the second render gate.
 * No URL/query/localStorage can activate the expansion. */
export function prepareExpansion(base:OfficeMapPlugin,delivery:ExpansionDelivery):PreparedExpansion{
  if(base.id!==expansionFence.mapId||!delivery||!Number.isSafeInteger(delivery.revision)||delivery.revision<0||
    Object.keys(delivery).length!==2||!Object.hasOwn(delivery,"active"))throw Error("扩建版本或地图不匹配");
  if(delivery.active===null)return {revision:delivery.revision,map:base,compiled:null};
  if(delivery.active.revision!==delivery.revision||delivery.revision===0)throw Error("拒绝未生效的扩建版本");
  const v=validateExpansion(delivery.active,base);
  if(!v.valid)throw Error("扩建生效快照未通过校验："+v.errors.join("; "));
  return {revision:delivery.revision,map:expandedMap(base,v.compiled),compiled:v.compiled};
}

/** Keep a saved newer active world until that revision (or a newer
 * authoritative rollback) has passed the render transaction. */
export function canSaveExpansionState(saved:number|undefined,current:number){
 return !Number.isSafeInteger(saved)||saved!<0||current>=saved!;
}
