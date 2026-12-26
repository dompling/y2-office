import {privateDraft} from "../../../../server/src/world/validate";
import type {Blueprint} from "../domain/blueprint";

// Local-only append log, separate from Muse state and any server revision.
export type Revision={localKey?:string;version:number;created:number;name:string;blueprint:unknown};
export function restorePlot(raw:unknown){
  return privateDraft(raw);
}

export function nextRevision(head:number,expected:number,name:string,raw:Blueprint):Revision{
  if(head!==expected)throw Error("其他页面已保存新版本，请刷新版本列表");
  const label=name.trim();
  if(!label||label.length>40)throw Error("请输入 1 到 40 个字的蓝图名");
  return {version:head+1,created:Date.now(),name:label,blueprint:restorePlot(raw)};
}
type Save={localKey:string;expected:number;name:string;plan:Blueprint};
export function historyOnDevice(save?:Save):Promise<Revision[]>{
  return new Promise((resolve,reject)=>{
    let blocked=false;
    const request=indexedDB.open("y2-workshop-v1:"+location.pathname,2);
    request.onupgradeneeded=()=>{
      const db=request.result;
      const store=db.objectStoreNames.contains("snapshots")?request.transaction!.objectStore("snapshots"):
        db.createObjectStore("snapshots",{keyPath:"version"});
      store.createIndex("world","localKey");
    };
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
          // Include the last revision of every older world, without loading all models.
          const index=store.index("world");
          const seen=new Set(rows.map(r=>r.localKey));
          const worlds=index.openKeyCursor(null,"nextunique");
          worlds.onsuccess=()=>{
            const cursor=worlds.result;
            if(!cursor)return;
            const name=String(cursor.key);
            if(!seen.has(name)){
              const newest=index.openCursor(name,"prev");
              newest.onsuccess=()=>{if(newest.result)rows.push(newest.result.value);};
            }
            cursor.continue();
          };
          if(!save)return;
          try{
            const row=nextRevision(rows[0]?.version??0,save.expected,save.name,save.plan);
            row.localKey=save.localKey;
            store.add(row);rows=[row,...rows];
          }catch(e){reason=e;tx.abort();}
        };
      }catch(e){reject(e);}
      finally{db.close();}
    };
  });
}
