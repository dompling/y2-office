import type { AssetLease,AssetSession } from "../plugins/assetRuntime";
/** One transaction owns its pre-parsed (not rendered) assets until a
 * staging world claims them. A claimed object is never disposed by the
 * old transaction. Cancellation releases only its still-owned objects. */
type Entry<T>={lease:AssetLease<T>;dispose:(value:T)=>void};
export class PreparedAssets<T>{
  private readonly entries=new Map<string,Entry<T>>();
  private closed=false;
  add(id:string,lease:AssetLease<T>,dispose:(value:T)=>void){
    if(this.closed||this.entries.has(id)){
      try{dispose(lease.value);}finally{lease.release();}
      throw new Error(this.closed?"Prepared world already closed":"Duplicate prepared asset "+id);
    }
    this.entries.set(id,{lease,dispose});
  }
  take(id:string,target:AssetSession):AssetLease<T>|undefined {
    const entry=this.entries.get(id);
    if(!entry||this.closed)return undefined;
    const moved=entry.lease.transferTo(target);
    this.entries.delete(id);
    return moved;
  }
  get pending(){return this.entries.size;}
  close(){
    if(this.closed)return;
    this.closed=true;
    const pending=[...this.entries.values()];this.entries.clear();
    for(const entry of pending){
      try{entry.dispose(entry.lease.value);}
      catch(err){console.warn("Prepared world resource disposal failed",err);}
      finally{entry.lease.release();}
    }
  }
}
