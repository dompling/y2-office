import React from "react";
import {createRoot} from "react-dom/client";
import {OfficeScene} from "../../client/src/OfficeScene";
import {awaitVerifiedEncounter,type EncounterTransport} from "../../client/src/encounterClient";
const w=window as typeof window & {
 __Y2_STAIR_IDLE_OFFICE?:boolean;
 __Y2_CLEAR_STAIRS?:boolean;
 __Y2_CROSSING?:boolean;
 __encounterTransport:EncounterTransport;
 __crossingEncounterCalls:unknown[];
 __crossingEncounterHookInstalled:boolean;
};
const members=[
 {id:1,name:"多啦A",role:"联络",color:"#297fbd",status:"idle" as const},
 {id:2,name:"Hana",role:"创意",color:"#e77fa0",status:"idle" as const},
 {id:3,name:"Ziggy",role:"调研",color:"#e39c42",status:"busy" as const},
 {id:4,name:"恒恒的 Muse",role:"执行",color:"#0f766e",status:"slacking" as const},
 {id:5,name:"Gemini",role:"设计",color:"#6665b8",status:"idle" as const},
 {id:6,name:"大宝",role:"技术",color:"#337c73",status:"idle" as const},
].map(m=>(w.__Y2_CLEAR_STAIRS||w.__Y2_CROSSING&&m.id!==1)?{...m,status:"busy" as const}:m);
function Fixture(){
 const [selected,setSelected]=React.useState(0),[revoked,setRevoked]=React.useState(false);
 w.__crossingEncounterHookInstalled=true;
 return <>
  <button aria-label="夹具切换Hana" style={{position:"absolute",zIndex:100,left:1,top:1,background:"white"}} onClick={()=>setSelected(2)}>Hana</button>
  <button aria-label="夹具撤销主人控制" style={{position:"absolute",zIndex:100,left:60,top:1,background:"white"}} onClick={()=>setRevoked(true)}>撤权</button>
  <OfficeScene members={members} doingTitles={{3:"离线验收"}} attentionCount={0} canControlBoss={!revoked} paused={false} controlledId={selected}
    onSelectMember={()=>{}} onHotspot={()=>{}} onEncounterChat={(memberId,text,history,scene)=>{
      w.__crossingEncounterCalls.push({memberId,text});
      return awaitVerifiedEncounter({memberId,message:text,history,sceneName:scene.name,sceneBackground:scene.background,controlledName:scene.controlledName},w.__encounterTransport,scene.signal);
    }}/>
 </>;
}
createRoot(document.getElementById("root")!).render(<Fixture/>);
