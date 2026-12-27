import type {CompiledExpansion} from "../../../../server/src/world/expansion";
import type {ManualCameraPose,ManualCameraMode} from "../../engine/cameraInput";
import type {FloorFocus} from "../../engine/godFloorView";
export type CardroomGame="poker"|"mahjong";
type Vec=readonly [number,number,number];
export type TableViewport={width:number;height:number};
export type WorldCameraRestore={mapId:string;revision:number;mode:ManualCameraMode;pose:ManualCameraPose;floor:FloorFocus;locked:boolean;fov:number};
type Seat={id:string;support:Vec;yaw:number};
export type TableLayout={game:CardroomGame;revision:number;tableId:string;table:Vec;seatId:string;seats:readonly Seat[];corners:readonly Vec[];elevation:number};
export type TableCameraPose={kind:"orthographic";target:Vec;position:Vec;up:Vec;right:Vec;forward:Vec;left:number;rightEdge:number;bottom:number;top:number;near:number;far:number;pixelsPerMetre:number;safe:{left:number;right:number;top:number;bottom:number};viewport:TableViewport};
const specs={
 poker:{table:"poker-table",asset:"annex-poker-table",seatIds:["poker-n0","poker-n1","poker-n2","poker-s0","poker-s1","poker-s2"],elevation:Math.PI*59/180},
 mahjong:{table:"mahjong-table",asset:"annex-mahjong-table",seatIds:["mahjong-n","mahjong-s","mahjong-w","mahjong-e"],elevation:Math.PI*67/180},
} as const;
const finite=(n:number)=>Number.isFinite(n);
const copy=<T>(v:T):T=>JSON.parse(JSON.stringify(v));
const dot=(a:Vec,b:Vec)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const add=(a:Vec,b:Vec,k=1):Vec=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k];
const sub=(a:Vec,b:Vec)=>add(a,b,-1);
const box=(x0:number,x1:number,y0:number,y1:number,z0:number,z1:number):Vec[]=>[x0,x1].flatMap(x=>[y0,y1].flatMap(y=>[z0,z1].map(z=>[x,y,z] as Vec)));
/** A table view exists only for a coherent set of real compiled seats. */
export function tableLayout(c:CompiledExpansion,game:CardroomGame,seatId:string):TableLayout{
 const spec=specs[game];if(!spec||c.revision<1||!Number.isSafeInteger(c.revision))throw Error("无效棋牌室生效版本");
 const table=c.furniture.find(f=>f.id===spec.table&&f.asset.id===spec.asset);
 if(!table||!spec.seatIds.some(s=>s===seatId))throw Error("桌位无效");
 const solid=c.solids.find(s=>s.kind==="item"&&s.id===spec.table);
 if(!solid)throw Error("桌子实体不存在");
 const seats:Seat[]=spec.seatIds.map(id=>{
  const f=c.furniture.find(f=>f.id===id&&f.asset.id==="annex-chair"),slot=c.slots.find(s=>s.item===id&&s.verb==="sit");
  if(!f||!slot)throw Error("桌位未完整绑定");
  const dx=table.at[0]-slot.support[0],dz=table.at[2]-slot.support[2],d=Math.hypot(dx,dz);
  if(!finite(d)||d<.45||d>3.4||(Math.sin(slot.yaw)*dx+Math.cos(slot.yaw)*dz)/d<.45)throw Error("座位与桌向不符");
  return {id,support:[...slot.support],yaw:slot.yaw};
 });
 const corners=box(solid.x0,solid.x1,0,solid.top,solid.z0,solid.z1);
 for(const s of seats)corners.push(...box(s.support[0]-.38,s.support[0]+.38,0,1.5,s.support[2]-.38,s.support[2]+.38));
 return {game,revision:c.revision,tableId:spec.table,seatId,table:[...table.at],seats,corners,elevation:spec.elevation};
}
export function fitTableCamera(layout:TableLayout,viewport:TableViewport):TableCameraPose{
 const {width:w,height:h}=viewport;
 if(!finite(w)||!finite(h)||w<240||h<280||w>10000||h>10000)throw Error("无效牌桌视口");
 const seat=layout.seats.find(s=>s.id===layout.seatId);if(!seat)throw Error("缺少当前玩家桌位");
 const phone=w<700||w/h<.85;
 const safe={left:phone?12:40,right:w-(phone?12:40),top:phone?62:64,bottom:h-(phone?(layout.game==="mahjong"?214:186):(layout.game==="mahjong"?156:140))};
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
