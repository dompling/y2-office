import {emptyPlot,type Point,type Level} from "../domain/blueprint";
import type {Asset} from "../domain/assets";
import {catalog} from "../furniture/catalog";
import {studioSizes} from "../../../../server/src/world/dimensions";
import {draw,workshop} from "./room";
import {copyStorey} from "./storeys";

// Preserve the legacy desk/meeting identifiers. The editable geometry uses
// a new metre grid and never edits the legacy scene or the production roster.
export function grovePlan(){
  const plan=emptyPlot("site","森间 · 可编辑事务所",16000,14000);
  plan.spawn.at=[8000,13000];
  plan.assets=workshop().read().blueprint.assets;
  const ground=plan.levels[0]!;
  ground.floorFinish="oak";
  function line(a:Point,b:Point){
    const from="v"+a.join("-"),to="v"+b.join("-");
    ground.vertices[from]=a;ground.vertices[to]=b;
    ground.walls.push({id:"grove-"+ground.walls.length,from,to,thickness:120});
  }
  const corners:Point[]=[[500,500],[15500,500],[15500,12500],[500,12500]];
  corners.forEach((a,i)=>line(a,corners[(i+1)%4]!));
  line([9000,500],[9000,12500]);
  line([500,6500],[9000,6500]);
  function cut(p:Point,kind:"door"|"window"="door"){
    const cmd=draw(ground,kind,p)[0]!;
    if(cmd.type==="structure")ground.openings=cmd.structure.openings;
  }
  cut([8000,12500]);cut([9000,5500]);cut([9000,10000]);cut([7500,6500]);
  for(const x of [2500,6500,11500,14000])cut([x,500],"window");
  cut([500,9000],"window");cut([15500,3500],"window");
  const add=copyStorey(ground)[0]!;
  if(add.type!=="upper"||!add.floor)throw Error("无法创建二楼");
  const upper=add.floor;
  plan.levels.push(upper);plan.stair={at:[12000,8000],axis:"x"};
  ground.uses=[{use:"办公室",at:[1000,1000]},{use:"办公室",at:[10000,1000]},{use:"咖啡区",at:[1000,7000]}];
  upper.uses=[{use:"会议室",at:[1000,1000]},{use:"书房",at:[10000,1000]},{use:"客厅",at:[1000,7000]}];
  function place(l:Level,id:string,model:string,at:Point,yaw=0){
    let asset=plan.assets.find(a=>a.id===model);
    if(!asset){
      const kit=catalog.find(c=>c.asset.id===model);
      const built:Asset=kit?structuredClone(kit.asset):{id:model,version:1,source:"studio",size:[...studioSizes[model]!]};
      plan.assets.push(built);asset=built;
    }
    l.items.push({id,asset:asset.id,version:1,at,yaw,slots:[]});
  }
  for(const [i,x] of [4000,12000].entries()){
    place(ground,"team-"+i,"team-table",[x,2500]);
    for(let j=0;j<3;j++)place(ground,"desk-seat-"+(i*3+j),"work-chair",[x+(j-1)*1000,3500],180);
    place(ground,"green-"+i,"pottedplant",[x+2500,2000]);
  }
  place(ground,"coffee","tablecoffee",[5000,9000]);
  place(ground,"coffee-stool-2","loungechair",[3000,9000],90);
  place(ground,"coffee-stool-3","loungechair",[7000,9000],270);
  place(ground,"tree","pottedplant",[10500,10500]);
  place(upper,"forum","forum-table",[4500,3500]);
  for(let i=0;i<8;i++)place(upper,"meet-"+i,"work-chair",[3000+i%4*1000,i<4?2000:5000],i<4?0:180);
  place(upper,"reading","bookcaseclosedwide",[12000,1500]);
  place(upper,"study","loungechair",[12000,3500],180);
  place(upper,"sofa-2","loungesofa",[4000,8500]);
  place(upper,"light","lamproundfloor",[5500,8500]);
  return plan;
}
