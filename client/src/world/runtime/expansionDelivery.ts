import type {ExpansionDelivery} from "./expansionRuntime";
export type ExpansionPollReply={revision:number;changed:boolean;content:string};
export const EXPANSION_POLL_MS=2500;
/** Keep the last accepted delivery on transient RPC failure or a stale
 * response. Only authoritative, newer active versions reach the staged
 * world. A newer null active is an explicit rollback, not a missing draft. */
export function acceptExpansionPoll(previous:ExpansionDelivery|undefined,reply:ExpansionPollReply):ExpansionDelivery{
 const rev=reply.revision;
 if(!Number.isSafeInteger(rev)||rev<0||rev>999999999||typeof reply.changed!=="boolean"||typeof reply.content!=="string"||reply.content.length>150000)
   throw Error("扩建版本响应无效");
 if(previous&&rev<previous.revision)throw Error("收到过期扩建版本，保留当前地图");
 if(!reply.changed){
   if(reply.content!==""||!previous||rev!==previous.revision)throw Error("扩建版本确认不一致");
   return previous;
 }
 if(previous&&rev===previous.revision)return previous;
 const active=JSON.parse(reply.content) as ExpansionDelivery["active"];
 if(active!==null&&(!active||typeof active!=="object"||Object.keys(active).length!==2||
    active.revision!==rev||rev===0||!Object.hasOwn(active,"blueprint")))throw Error("扩建生效版本正文不一致");
 return {revision:rev,active};
}
