import React from "react";
import { createRoot } from "react-dom/client";
import { OfficeScene } from "../../client/src/OfficeScene";

const members=[
  {id:1,name:"多啦A",role:"联络",color:"#297fbd",status:"idle" as const},
  {id:2,name:"Hana",role:"创意",color:"#e77fa0",status:"idle" as const},
  {id:3,name:"Ziggy",role:"调研",color:"#e39c42",status:"busy" as const},
  {id:4,name:"恒恒的 Muse",role:"执行",color:"#0f766e",status:"slacking" as const},
  {id:5,name:"Gemini",role:"设计",color:"#6665b8",status:"idle" as const},
  {id:6,name:"大宝",role:"技术",color:"#337c73",status:"idle" as const},
];
// The real component, real GLBs and interactions; fixture data only.
// Never calls the production Muse action endpoint or claims model replies.
const root=createRoot(document.getElementById("root")!);
root.render(<OfficeScene members={members} doingTitles={{3:"离线验收"}} attentionCount={1}
  canControlBoss={true} paused={false} controlledId={0}
  onHotspot={()=>{}} onSelectMember={()=>{}}/>);
