import React from "react";
import {createRoot} from "react-dom/client";
import {OfficeScene} from "../../client/src/OfficeScene";
import {sampleCardroom,editExpansion} from "../../server/src/world/expansion";
import type {ExpansionDelivery} from "../../client/src/world/runtime/expansionRuntime";
// Isolated fixture: a successful real UI render never deploys an active
// production blueprint or sends an employee message. RPC is blocked in build.
const plan=sampleCardroom();
const members=[
  {id:1,name:"多啦A",role:"联络",color:"#297fbd",status:"idle" as const},
  {id:2,name:"Hana",role:"创意",color:"#e77fa0",status:"idle" as const},
  {id:3,name:"Ziggy",role:"调研",color:"#e39c42",status:"busy" as const},
  {id:4,name:"恒恒",role:"执行",color:"#0f766e",status:"slacking" as const},
  {id:5,name:"Gemini",role:"设计",color:"#6665b8",status:"idle" as const},
  {id:6,name:"大宝",role:"技术",color:"#337c73",status:"idle" as const},
];
function Fixture(){
 const [delivery,setDelivery]=React.useState<ExpansionDelivery>({revision:1,active:{revision:1,blueprint:plan}});
 React.useEffect(()=>{
  (window as any).__expansionFixture=(n:number)=>{
   if(n===2)setDelivery({revision:2,active:{revision:2,blueprint:editExpansion(plan,{type:"furniture_move",id:"poker-table",at:[2750,4150],yaw:0})}});
   else if(n===3)setDelivery({revision:3,active:null});
  };return ()=>delete (window as any).__expansionFixture;
 },[]);
 return <><OfficeScene members={members} doingTitles={{}} attentionCount={0} controlledId={0} canControlBoss={true}
   activeExpansion={delivery} onHotspot={()=>{}} onSelectMember={()=>{}}/><div style={{position:"absolute",bottom:4,left:5,zIndex:999,pointerEvents:"none",background:"#29444a",color:"white",borderRadius:8,padding:"3px 7px",fontSize:11}}>测试夹具：草稿预览，未生效</div></>;
}
createRoot(document.getElementById("root")!).render(<Fixture/>);
