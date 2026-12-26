import type {WorldApi} from "./Sync";
import {useEffect} from "react";
import {Workshop} from "./Workshop";

type State={
  owner:boolean;active:boolean;switching:boolean;playable:boolean;
  paused:boolean;dialogue:boolean;webglError:boolean;
};
export function canBuildHere(state:State){
  return state.owner&&state.active&&!state.switching&&state.playable&&
    !state.paused&&!state.dialogue&&!state.webglError;
}
export function WorkshopButton({allowed,onOpen}:{allowed:boolean;onOpen:()=>void}){
  return allowed?<button type="button" className="mb-2 w-full rounded-xl bg-emerald-800 p-2 text-sm font-bold text-white"
    onClick={onOpen}>自由建造 · 试验</button>:null;
}
export function WorkshopEntry({allowed,open,setOpen,api}:{api?:WorldApi;
  allowed:boolean;open:boolean;setOpen:(open:boolean)=>void;
}){
  useEffect(()=>{if(!allowed&&open)setOpen(false);},[allowed,open,setOpen]);
  return allowed&&open?<Workshop api={api} onExit={()=>setOpen(false)}/>:null;
}
