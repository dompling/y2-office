import {PlanError} from "../domain/blueprint";
import {createDraft,type Command} from "../domain/draft";
import {prepareParcel} from "./parcel";

type Preview = NonNullable<ReturnType<typeof prepareParcel>>;

// One session owns local edits for one world. The revision is scoped to
// (worldId, plotId); switching plots also invalidates pending renders.
export function createWorldSession(worldId:string, options:{enabled:boolean}){
  if(!worldId.trim())throw new PlanError("worldId","世界标识不能为空");
  const plots=new Map<string,ReturnType<typeof createDraft>>();
  let selected:string|undefined;
  let sequence=0;
  let active:{plotId:string;preview:Preview}|undefined;
  function current(){
    const draft=selected===undefined?undefined:plots.get(selected);
    if(!draft)throw new PlanError("plotId","请先选择地块");
    return draft;
  }
  function read(){
    return {worldId,plotId:selected!,...current().read()};
  }
  return {
    add(plotId:string,blueprint:unknown){
      if(!plotId.trim()||plots.has(plotId))throw new PlanError("plotId","地块标识为空或已存在");
      plots.set(plotId,createDraft(blueprint));
    },
    select(plotId:string){
      if(!plots.has(plotId))throw new PlanError("plotId","未知地块");
      selected=plotId;
      sequence++;
      return read();
    },
    read,localKey:()=>current().localKey(),
    edit(base:{worldId:string;plotId:string;revision:number},operation:readonly Command[]|"undo"|"redo"){
      if(base.worldId!==worldId||base.plotId!==selected)throw new PlanError("plotId","编辑目标已改变");
      const draft=current();
      if(operation==="undo"||operation==="redo")draft[operation](base.revision);
      else draft.commit(base.revision,operation);
      sequence++;
      return read();
    },
    prepare(){
      const snapshot=read();
      const preview=prepareParcel(options.enabled,snapshot);
      if(!preview)return null;
      const token=++sequence;
      // Commit only after the caller has validated its own candidate frame.
      // The caller owns GPU resources and disposes rejected candidates.
      return {preview,commit(){
        if(token!==sequence||snapshot.plotId!==selected)return false;
        active={plotId:snapshot.plotId,preview};
        sequence++;
        return true;
      }};
    },
    active:()=>active,
    close(){sequence++;active=undefined;selected=undefined;plots.clear();},
  };
}
