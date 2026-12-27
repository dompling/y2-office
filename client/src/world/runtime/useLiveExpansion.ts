import {useRef} from "react";
import {useQuery} from "@tanstack/react-query";
import {acceptExpansionPoll,EXPANSION_POLL_MS,type ExpansionPollReply} from "./expansionDelivery";
import type {ExpansionDelivery} from "./expansionRuntime";
/** Real App uses the Space action; tests inject a scoped local transport.
 * Small version responses are polled only while visible, with window
 * refocus/reconnect recovery. The large GLB is never part of this RPC. */
export function useLiveExpansion(read:(args:{knownRevision:number})=>Promise<ExpansionPollReply>,enabled:boolean){
 const last=useRef<ExpansionDelivery|undefined>(undefined);
 return useQuery({
  queryKey:["office-expansion-active"],
  queryFn:async()=>{
   const reply=await read({knownRevision:last.current?.revision??-1});
   const accepted=acceptExpansionPoll(last.current,reply);last.current=accepted;return accepted;
  },
  enabled,staleTime:0,refetchInterval:EXPANSION_POLL_MS,refetchIntervalInBackground:false,
  refetchOnWindowFocus:true,refetchOnReconnect:true,refetchOnMount:true,retry:1,
 });
}
