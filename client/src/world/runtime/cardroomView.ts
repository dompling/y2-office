import type {TableLayout} from "../../../../server/src/games/tableLayout";
export {tableLayout,type TableLayout,type CardroomGame} from "../../../../server/src/games/tableLayout";
import type {ManualCameraPose,ManualCameraMode} from "../../engine/cameraInput";
import type {FloorFocus} from "../../engine/godFloorView";
type Vec=readonly [number,number,number];
export type TableViewport={width:number;height:number};
export type WorldCameraRestore={mapId:string;revision:number;mode:ManualCameraMode;pose:ManualCameraPose;floor:FloorFocus;locked:boolean;fov:number};
export type TableCameraPose={kind:"orthographic";target:Vec;position:Vec;up:Vec;right:Vec;forward:Vec;left:number;rightEdge:number;bottom:number;top:number;near:number;far:number;pixelsPerMetre:number;safe:{left:number;right:number;top:number;bottom:number};viewport:TableViewport};
const finite=(n:number)=>Number.isFinite(n);
const copy=<T>(v:T):T=>JSON.parse(JSON.stringify(v));
const dot=(a:Vec,b:Vec)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const add=(a:Vec,b:Vec,k=1):Vec=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k];
const sub=(a:Vec,b:Vec)=>add(a,b,-1);
export function fitTableCamera(layout:TableLayout,viewport:TableViewport):TableCameraPose{
 const {width:w,height:h}=viewport;
 if(!finite(w)||!finite(h)||w<240||h<280||w>10000||h>10000)throw Error("无效牌桌视口");
 const seat=layout.seats.find(s=>s.id===layout.seatId);if(!seat)throw Error("缺少当前玩家桌位");
 const phone=w<700||w/h<.85;
 const safe={left:phone?12:40,right:w-(phone?12:40),top:phone?(layout.game==="poker"?188:164):160,bottom:h-(phone?(layout.game==="mahjong"?300:250):(layout.game==="mahjong"?270:234))};
 if(safe.bottom-safe.top<h*.38){safe.top=24;safe.bottom=h*.62;}
 const yaw=seat.yaw,e=layout.elevation,cos=Math.cos(e),sin=Math.sin(e);
 const outward:Vec=[-Math.sin(yaw)*cos,sin,-Math.cos(yaw)*cos];
 const right:Vec=[outward[2]/cos,0,-outward[0]/cos];
 const up:Vec=[-outward[1]*outward[0]/cos,cos,-outward[1]*outward[2]/cos];
 const origin:Vec=[layout.table[0],.65,layout.table[2]];
 const coords=layout.corners.map(p=>{const q=sub(p,origin);return [dot(q,right),dot(q,up)] as const;});
 const x0=Math.min(...coords.map(a=>a[0])),x1=Math.max(...coords.map(a=>a[0])),y0=Math.min(...coords.map(a=>a[1])),y1=Math.max(...coords.map(a=>a[1]));
 const scale=Math.min((safe.right-safe.left)/(x1-x0+.28),(safe.bottom-safe.top)/(y1-y0+.28));
 const viewW=w/scale,viewH=h/scale,desiredY=h/2-(safe.top+safe.bottom)/2;
 const target=add(add(origin,right,(x0+x1)/2),up,(y0+y1)/2-desiredY/scale);
 return {kind:"orthographic",target,position:add(target,outward,10),up,right,forward:outward,left:-viewW/2,rightEdge:viewW/2,bottom:-viewH/2,top:viewH/2,near:.1,far:45,pixelsPerMetre:scale,safe,viewport:copy(viewport)};
}
export function projectTablePoint(camera:TableCameraPose,point:Vec):[number,number]{
 const d=sub(point,camera.target);
 return [camera.viewport.width/2+dot(d,camera.right)*camera.pixelsPerMetre,camera.viewport.height/2-dot(d,camera.up)*camera.pixelsPerMetre];
}
export type TableCameraInput="follow"|"walk"|"drag"|"orbit"|"pinch"|"wheel"|"reset"|"switch-mode"|"switch-floor"|"switch-person";
/** Trusted game host starts only on seated-round event. Existing world
 * camera state is retained, not persisted as a table preset. */
export class FixedTableCamera {
 private state:{roundId:string;layout:TableLayout;restore:WorldCameraRestore;pose:TableCameraPose}|null=null;
 get active(){return this.state!==null;}
 current(){return this.state?copy(this.state.pose):null;}
 begin(input:{roundId:string;layout:TableLayout;restore:WorldCameraRestore;viewport:TableViewport}){
  if(!/^[A-Za-z0-9_-]{1,96}$/.test(input.roundId)||input.restore.mapId!=="y2-office"||input.restore.revision!==input.layout.revision)throw Error("牌局/地图修订不匹配");
  if(this.state){
   if(this.state.roundId!==input.roundId||this.state.layout.game!==input.layout.game||this.state.layout.seatId!==input.layout.seatId||this.state.layout.revision!==input.layout.revision)throw Error("另一牌局正在锁定镜头");
   return copy(this.state.pose);
  }
  const layout=copy(input.layout),pose=fitTableCamera(layout,input.viewport);
  this.state={roundId:input.roundId,layout,pose,restore:copy(input.restore)};return copy(pose);
 }
 blocks(_input:TableCameraInput){return this.active;}
 resize(viewport:TableViewport){
  if(!this.state)return null;
  if(this.state.pose.viewport.width===viewport.width&&this.state.pose.viewport.height===viewport.height)return copy(this.state.pose);
  this.state.pose=fitTableCamera(this.state.layout,viewport);return copy(this.state.pose);
 }
 end(roundId:string){
  if(!this.state||this.state.roundId!==roundId)return null;
  const restore=copy(this.state.restore);this.state=null;return restore;
 }
}
