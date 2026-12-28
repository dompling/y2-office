import type {CompiledExpansion} from "../world/expansion";
export type CardroomGame="poker"|"mahjong";
type Vec=readonly [number,number,number];
type Seat={id:string;support:Vec;yaw:number};
export type TableLayout={game:CardroomGame;revision:number;tableId:string;table:Vec;seatId:string;seats:readonly Seat[];corners:readonly Vec[];elevation:number};
export const cardroomSpecs={
 poker:{table:"poker-table",asset:"annex-poker-table",seatIds:["poker-n0","poker-n1","poker-n2","poker-s2","poker-s1","poker-s0"],elevation:Math.PI*59/180},
 mahjong:{table:"mahjong-table",asset:"annex-mahjong-table",seatIds:["mahjong-n","mahjong-w","mahjong-s","mahjong-e"],elevation:Math.PI*67/180},
} as const;
const finite=(n:number)=>Number.isFinite(n);
const box=(x0:number,x1:number,y0:number,y1:number,z0:number,z1:number):Vec[]=>[x0,x1].flatMap(x=>[y0,y1].flatMap(y=>[z0,z1].map(z=>[x,y,z] as Vec)));
/** A table view exists only for a coherent set of real compiled seats. */
export function tableLayout(c:CompiledExpansion,game:CardroomGame,seatId:string):TableLayout{
 const spec=cardroomSpecs[game];if(!spec||c.revision<1||!Number.isSafeInteger(c.revision))throw Error("无效棋牌室生效版本");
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
