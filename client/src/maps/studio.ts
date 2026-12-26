import type { OfficeMapPlugin } from "./types";
import { y2OfficeMap as base } from "./y2Office";
import { grove, studioId } from "./studioLayout";

const accents = new Map([
  ["F04 /",0x577765], ["F05 /",0x9ab19c], ["F06 /",0xf5e6cb],
  ["F08 /",0xc99968], ["F09 /",0x454e49], ["F10 /",0xc39a61],
  ["F13 /",0x839fa5], ["F14 /",0xc5744b], ["F16 /",0xe2c29d],
]);
const art = base.artDirection!;
export const studioMap: OfficeMapPlugin = {
  ...base,
  id: studioId,
  name: "Y2 · 森间",
  subtitle: "双层事务所 · 原木与鼠尾草绿",
  description: "从前厅沿黄铜地标走向树岛，左侧是工位与会客厅，右侧是松间咖啡和楼梯。二楼设有圆桌评审区和书房。",
  background: base.background + " 森间版前厅有环形木花池和室内树，二楼圆桌铺有深绿色地毯。",
  modelAsset: {...base.modelAsset, id: "map/"+studioId+"/building"},
  circles: [...base.circles, grove],
  zones: base.zones.map(zone=>zone.id==="boss"?{...zone,name:"安静的书房"}:zone),
  artDirection: {
    ...art, id: "y2-grove-v1",
    materials: art.materials.map(rule=>{
      const color=accents.get(rule.prefix);
      return color===undefined ? rule : {...rule,color};
    }),
  },
};
