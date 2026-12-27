import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {OfficeScene} from "../../client/src/OfficeScene";
import {useLiveExpansion} from "../../client/src/world/runtime/useLiveExpansion";
import type {ExpansionPollReply} from "../../client/src/world/runtime/expansionDelivery";
// Actual shared polling hook and real OfficeScene; transport is intercepted by
// the browser fixture and invokes the real isolated Bun SQLite action handler.
const members=[
 {id:1,name:"多啦A",role:"联络",color:"#297fbd",status:"idle" as const},
 {id:2,name:"Hana",role:"创意",color:"#e77fa0",status:"idle" as const},
 {id:3,name:"Ziggy",role:"调研",color:"#e39c42",status:"busy" as const},
 {id:4,name:"恒恒",role:"执行",color:"#0f766e",status:"slacking" as const},
 {id:5,name:"Gemini",role:"设计",color:"#6665b8",status:"idle" as const},
 {id:6,name:"大宝",role:"技术",color:"#337c73",status:"idle" as const},
];
async function read(args:{knownRevision:number}):Promise<ExpansionPollReply>{
 const res=await fetch("/fixture-read-active",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(args)});
 if(!res.ok)throw Error("fixture RPC failed "+res.status);
 return res.json();
}
function Fixture(){
 const q=useLiveExpansion(read,true);
 return <><OfficeScene members={members} doingTitles={{}} attentionCount={0} controlledId={0} canControlBoss={true}
  activeExpansion={q.data} onHotspot={()=>{}} onSelectMember={()=>{}}/>
  <div id="bridge-version" data-poll-revision={q.data?.revision??-1} data-poll-error={q.isError}
    style={{position:"absolute",bottom:4,left:5,zIndex:999,pointerEvents:"none",background:"#29444a",color:"white",borderRadius:8,padding:"3px 7px",fontSize:11}}>隔离真实RPC夹具 · rev {q.data?.revision??"…"} · 非生产生效</div></>;
}
createRoot(document.getElementById("root")!).render(<QueryClientProvider client={new QueryClient()}><Fixture/></QueryClientProvider>);
