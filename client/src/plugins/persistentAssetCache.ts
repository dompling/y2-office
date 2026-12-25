// Best-effort persistent *bytes* only. GPU objects and active leases remain
// owned by AssetSession. Keep metadata separate so eviction never reads all
// model buffers into memory. IDB read/write transactions serialize across tabs.
const DB_NAME="y2-office-verified-assets-v1";
const CACHE_BYTES=64*1024*1024,MAX_ENTRIES=128;
const DEADLINE=750;
type Meta={key:string;size:number;used:number};
let connection:Promise<IDBDatabase|null>|undefined;

function database():Promise<IDBDatabase|null>{
 if(connection)return connection;
 try{
  if(!globalThis.indexedDB||!globalThis.crypto?.subtle)return Promise.resolve(null);
  connection=new Promise(resolve=>{
   let done=false;
   const finish=(db:IDBDatabase|null)=>{
    if(done){db?.close();return;}
    done=true;clearTimeout(timer);resolve(db);
   };
   const timer=setTimeout(()=>finish(null),DEADLINE);
   try{
    const request=globalThis.indexedDB.open(DB_NAME,1);
    request.onupgradeneeded=()=>{
     const db=request.result;db.createObjectStore("meta",{keyPath:"key"});db.createObjectStore("bytes");
    };
    request.onblocked=()=>finish(null);
    request.onerror=()=>finish(null);
    request.onsuccess=()=>{
     const db=request.result;
     db.onversionchange=()=>{db.close();connection=undefined;};
     db.onclose=()=>{connection=undefined;};
     finish(db);
    };
   }catch{finish(null);}
  });
  return connection;
 }catch{return Promise.resolve(null);}
}

async function transaction<T>(empty:T,work:(tx:IDBTransaction,result:(v:T)=>void)=>void):Promise<T>{
 const db=await database();
 if(!db)return empty;
 return new Promise<T>(resolve=>{
  let output=empty,done=false,tx:IDBTransaction|undefined;
  const finish=(v:T)=>{if(done)return;done=true;clearTimeout(timer);resolve(v);};
  const timer=setTimeout(()=>{try{tx?.abort();}catch{/* transaction already finished */}finish(empty);},DEADLINE);
  try{
   tx=db.transaction(["meta","bytes"],"readwrite");
   tx.oncomplete=()=>finish(output);
   tx.onabort=()=>finish(empty);
   tx.onerror=()=>finish(empty);
   work(tx,v=>{output=v;});
  }catch{try{tx?.abort();}catch{/* unavailable storage */}finish(empty);}
 });
}

function validKey(key:unknown):key is string{return typeof key==="string"&&/^[0-9a-f]{64}$/.test(key);}
function safeRequest(tx:IDBTransaction,work:()=>void){
 try{work();}catch{try{tx.abort();}catch{/* transaction already closed */}}
}
function validMeta(value:unknown,key:string):value is Meta{
 const m=value as Partial<Meta>|null;
 return !!m&&m.key===key&&Number.isSafeInteger(m.size)&&m.size!>0&&m.size!<=CACHE_BYTES&&Number.isFinite(m.used);
}
export async function persistentAssetKey(canonical:string):Promise<string|undefined>{
 try{
  // Only the digest of the canonical deployment/version/content identity is
  // stored. Signed URLs, query strings, paths and account data never appear
  // in IndexedDB metadata.
  if(!globalThis.indexedDB||!globalThis.crypto?.subtle)return;
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
 }catch{return undefined;}
}
export function readPersistentAsset(key:string,maxBytes:number):Promise<ArrayBuffer|undefined>{
 if(!validKey(key))return Promise.resolve(undefined);
 return transaction<ArrayBuffer|undefined>(undefined,(tx,result)=>{
  const meta=tx.objectStore("meta"),bytes=tx.objectStore("bytes");
  const discard=()=>{meta.delete(key);bytes.delete(key);};
  const request=meta.get(key);
  request.onsuccess=()=>safeRequest(tx,()=>{
   const m=request.result;
   if(!validMeta(m,key)||m.size>maxBytes){discard();return;}
   const payload=bytes.get(key);
   payload.onsuccess=()=>safeRequest(tx,()=>{
    const value=payload.result;
    if(!(value instanceof ArrayBuffer)||value.byteLength!==m.size){discard();return;}
    meta.put({...m,used:Date.now()});
    result(value);
   });
  });
 });
}
export function removePersistentAsset(key:string):Promise<void>{
 if(!validKey(key))return Promise.resolve();
 return transaction<void>(undefined,tx=>{
  tx.objectStore("meta").delete(key);tx.objectStore("bytes").delete(key);
 });
}
export function writePersistentAsset(key:string,bytes:ArrayBuffer):Promise<void>{
 if(!validKey(key)||!bytes.byteLength||bytes.byteLength>CACHE_BYTES)return Promise.resolve();
 return transaction<void>(undefined,tx=>{
  const meta=tx.objectStore("meta"),payload=tx.objectStore("bytes");
  const existing=meta.getAll();
  existing.onsuccess=()=>safeRequest(tx,()=>{
   const rows:Meta[]=[];
   for(const m of existing.result){
    if(!validMeta(m,m?.key)||!validKey(m.key)){meta.delete(m.key);payload.delete(m.key);continue;}
    if(m.key!==key)rows.push(m);
   }
   rows.sort((a,b)=>a.used-b.used||a.key.localeCompare(b.key));
   let total=bytes.byteLength+rows.reduce((sum,m)=>sum+m.size,0);
   while(rows.length+1>MAX_ENTRIES||total>CACHE_BYTES){
    const first=rows.shift();if(!first)break;
    total-=first.size;meta.delete(first.key);payload.delete(first.key);
   }
   meta.put({key,size:bytes.byteLength,used:Date.now()} satisfies Meta);payload.put(bytes,key);
  });
 });
}
export function clearPersistentAssetCache():Promise<void>{
 return transaction<void>(undefined,tx=>{
  tx.objectStore("meta").clear();tx.objectStore("bytes").clear();
 });
}
