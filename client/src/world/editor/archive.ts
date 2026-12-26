import {catalog} from "../furniture/catalog";
import {parseBlueprint,type Blueprint} from "../domain/blueprint";

// Local-only append log, separate from Muse state and any server revision.
export type Revision={version:number;created:number;name:string;blueprint:unknown};
export function restorePlot(raw:unknown){
  const plan=parseBlueprint(raw);
  if(plan.id!=="site"||plan.footprint.width!==8000||plan.footprint.depth!==7000||
     plan.spawn.level!=="L0"||plan.spawn.at.join()!=="4000,6000"||
     !plan.levels.length||plan.levels.length>2||
     plan.levels.some((l,i)=>l.id!=="L"+i||l.elevation!==3000*i||l.height!==3000||
       Object.values(l.vertices).some(p=>p.some(n=>n%500!==0))||
       l.walls.some(w=>w.thickness!==120))||
     !plan.assets.length||plan.assets.some((a,i)=>a.version!==1||
       (i===0?a.source!=="fixture":a.source==="fixture")||
       (a.source==="kenney"&&!catalog.some(c=>c.asset.id===a.id&&c.asset.size.join()===a.size.join())))||
     plan.assets[0]!.id!=="demo-chair"||
     plan.assets[0]!.version!==1||plan.assets[0]!.size.join()!=="500,850,500")
    throw Error("此蓝图不适用于当前小院");
  return plan;
}

export function nextRevision(head:number,expected:number,name:string,raw:Blueprint):Revision{
  if(head!==expected)throw Error("其他页面已保存新版本，请刷新版本列表");
  const label=name.trim();
  if(!label||label.length>40)throw Error("请输入 1 到 40 个字的蓝图名");
  return {version:head+1,created:Date.now(),name:label,blueprint:restorePlot(raw)};
}
type Save={expected:number;name:string;plan:Blueprint};
export function historyOnDevice(save?:Save):Promise<Revision[]>{
  return new Promise((resolve,reject)=>{
    let blocked=false;
    const request=indexedDB.open("y2-workshop-v1:"+location.pathname,1);
    request.onupgradeneeded=()=>request.result.createObjectStore("snapshots",{keyPath:"version"});
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>{blocked=true;reject(Error("请先关闭其他蓝图页面"));};
    request.onsuccess=()=>{
      const db=request.result;
      if(blocked){db.close();return;}
      let rows:Revision[]=[],reason:unknown;
      try{
        const tx=db.transaction("snapshots",save?"readwrite":"readonly");
        tx.onabort=()=>reject(reason??tx.error??Error("无法读写本机蓝图"));
        tx.oncomplete=()=>resolve(rows);
        const store=tx.objectStore("snapshots");
        const cursor=store.openCursor(null,"prev");
        cursor.onsuccess=()=>{
          const current=cursor.result;
          if(current&&rows.length<30){
            rows.push(current.value);current.continue();return;
          }
          if(!save)return;
          try{
            const row=nextRevision(rows[0]?.version??0,save.expected,save.name,save.plan);
            store.add(row);rows=[row,...rows.slice(0,29)];
          }catch(e){reason=e;tx.abort();}
        };
      }catch(e){reject(e);}
      finally{db.close();}
    };
  });
}
