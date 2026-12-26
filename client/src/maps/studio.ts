import type { OfficeMapPlugin } from "./types";
import { y2OfficeMap as base } from "./y2Office";
import { grove, studioId, shiftRow, chairs, banquette, cafeSeats, footprint, chairAnchor, forum } from "./studioLayout";

const accents = new Map([
  ["F04 /",0x577765], ["F05 /",0x9ab19c], ["F06 /",0xf5e6cb],
  ["F08 /",0xc99968], ["F09 /",0x454e49], ["F10 /",0xc39a61],
  ["F13 /",0x839fa5], ["F14 /",0xc5744b], ["F16 /",0xe2c29d],
]);
const art = base.artDirection!;
const desks=base.stations.desks.map(st=>{
  const d=shiftRow(st.z), x=st.x+d.x,z=st.z+d.z;
  return {...st,x,z,seatApproach:[x,z+(st.z > -2.35 ? .82 : -.82)] as const};
});
export const studioMap: OfficeMapPlugin = {
  ...base,
  id: studioId,
  name: "Y2 · 森间",
  subtitle: "双层事务所 · 原木与鼠尾草绿",
  description: "从前厅沿黄铜地标走向树岛，左侧是工位与会客厅，右侧是松间咖啡和楼梯。二楼设有八人圆桌和胡桃木书房。",
  background: base.background + " 森间版设两组三人工位、双人咖啡桌、会客长沙发和八席圆桌。前厅有环形木花池和室内树，二楼圆桌铺有深绿色地毯。",
  modelAsset: {...base.modelAsset, id: "map/"+studioId+"/building"},
  stations:{...base.stations,wander:base.stations.wander.map(s=>s.id==="work-stand"?{...s,x:-1.13}:s),desks,meet:chairs,
    sofa:[...base.stations.sofa,...banquette],coffeeStools:[...base.stations.coffeeStools,...cafeSeats]},
  circles:[...base.circles,{floor:1,...forum,r:1.13,label:"八人圆桌"},
    {floor:0,x:3.92,z:2.23,r:.39,label:"松间双人桌"},grove],
  colliders:[
    ...base.colliders.filter(c=>c.label!=="bench"&&c.label!=="meeting table+chairs"),
    ...desks.map(st=>({...footprint(st,.80,.47),...(st.z>-2.35?{z0:st.z-1.17}:{z1:st.z+1.17})})),
    {floor:0,x0:-6.67,x1:-2.31,z0:-2.49,z1:-2.21,label:"工位花槽"},
    ...chairs.map(st=>footprint(st,.40,.40)),
    ...cafeSeats.map(st=>footprint(st,.32,.31)),
    {floor:0,x0:-7.13,x1:-6.16,z0:2,z1:4.06,seat:true,label:"双人沙发"},
    {floor:1,x0:-7.68,x1:-7.26,z0:1.13,z1:4.55,label:"胡桃木书墙"},
  ],
  hotspots:base.hotspots.map(h=>{
    if(!h.id.startsWith("desk:"))return h;
    const d=shiftRow(h.z);
    return {...h,x:h.x+d.x,z:h.z+d.z};
  }),
  interactions:[
    ...(base.interactions??[]).filter(a=>!a.stationId.startsWith("desk-seat-")&&!a.stationId.startsWith("meet-")),
    ...desks.map(st=>chairAnchor(st,"Source__Office_Chair_12","work")),
    ...chairs.map((st,i)=>chairAnchor(st,"StudioForum_"+i,"sit")),
    ...banquette.map(st=>chairAnchor(st,"studio-decor-0","rest")),
    ...cafeSeats.map(st=>chairAnchor(st,"studio-decor-0","coffee")),
  ],
  zones: base.zones.map(zone=>zone.id==="work"?{...zone,point:[-1.13,-2.35] as [number,number]}:zone.id==="boss"?{...zone,name:"安静的书房"}:zone),
  artDirection: {
    ...art, id: "y2-grove-v1",
    materials: art.materials.map(rule=>{
      const color=accents.get(rule.prefix);
      return color===undefined ? rule : {...rule,color};
    }),
  },
};
