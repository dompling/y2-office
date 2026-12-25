// Best-effort persistent *bytes* only. GPU objects and active leases remain
// owned by AssetSession. Keep metadata separate so eviction never reads all
// model buffers into memory. IDB read/write transactions serialize across tabs.
const DB_NAME="y2-office-verified-assets-v1";
const CACHE_BYTES=64*1024*1024,MAX_ENTRIES=128;
const DEADLINE=750;
// Optional generation is a local write identity, not a content identity.
// Records from older builds without it remain readable (no IDB migration).
type Meta={key:string;size:number;used:number;generation?:string};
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

async function transaction<T>(empty:T,work:(tx:IDBTransaction,result:(v:T)=>void)=>void,mode:IDBTransactionMode="readwrite"):Promise<T>{
 const db=await database();
 if(!db)return empty;
 return new Promise<T>(resolve=>{
  let output=empty,done=false,tx:IDBTransaction|undefined;
  const finish=(v:T)=>{if(done)return;done=true;clearTimeout(timer);resolve(v);};
  const timer=setTimeout(()=>{try{tx?.abort();}catch{/* transaction already finished */}finish(empty);},DEADLINE);
  try{
   tx=db.transaction(["meta","bytes"],mode);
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
 return !!m&&m.key===key&&Number.isSafeInteger(m.size)&&m.size!>0&&m.size!<=CACHE_BYTES&&Number.isFinite(m.used)&&(m.generation===undefined||typeof m.generation==="string"&&/^[0-9a-f]{32}$/.test(m.generation));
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
// Read both stores in one consistent readonly snapshot. Independent
// startup reads no longer serialize behind one another just to touch LRU.
// Touches are best-effort metadata writes, never part of the byte trust.
type Touch={entry:Meta;used:number};
const touches=new Map<string,Touch>();let touchTimer:ReturnType<typeof setTimeout>|undefined,touchFlushing=false;
function recentMeta(m:Meta):Meta{
 const touch=touches.get(m.key);
 // A touch is valid only for the actual record observed by the readonly
 // snapshot. New writes (including same-size/same-millisecond replacements)
 // have a fresh generation. Legacy records use the exact observed metadata.
 if(!touch||touch.entry.size!==m.size||touch.entry.generation!==m.generation||
    m.generation===undefined&&touch.entry.used!==m.used||touch.used<=m.used)return m;
 return {...m,used:touch.used};
}
function scheduleTouches(){
 if(touchTimer!==undefined||touchFlushing||!touches.size)return;
 touchTimer=setTimeout(()=>{
  touchTimer=undefined;touchFlushing=true;
  // Retain observations until the asynchronous flush settles. Another
  // write/eviction may have been queued ahead of this transaction.
  const pending=[...touches];
  void transaction<void>(undefined,tx=>{
   const meta=tx.objectStore("meta");
   for(const [id] of pending){
    const request=meta.get(id);
    request.onsuccess=()=>safeRequest(tx,()=>{
     const m=request.result;
     if(!validMeta(m,id))return;
     const updated=recentMeta(m);
     if(updated!==m)meta.put(updated);
    });
   }
  }).finally(()=>{
   for(const [id,touch] of pending)if(touches.get(id)===touch)touches.delete(id);
   touchFlushing=false;scheduleTouches();
  });
 },100);
}
function touchLater(entry:Meta){
 const key=entry.key;
 if(!touches.has(key)&&touches.size>=MAX_ENTRIES){const first=touches.keys().next().value;if(first!==undefined)touches.delete(first);}
 touches.set(key,{entry,used:Math.max(Date.now(),recentMeta(entry).used)});
 scheduleTouches();
}
function discardInvalid(key:string,maxBytes:number){
 // An earlier invalid snapshot is not permission to delete a newer valid
 // write. Recheck both stores atomically before removing any bad record.
 return transaction<void>(undefined,tx=>{
  const meta=tx.objectStore("meta"),bytes=tx.objectStore("bytes");
  const discard=()=>{meta.delete(key);bytes.delete(key);};
  const request=meta.get(key);
  request.onsuccess=()=>safeRequest(tx,()=>{
   const m=request.result;
   if(!validMeta(m,key)||m.size>maxBytes){discard();return;}
   const payload=bytes.get(key);
   payload.onsuccess=()=>safeRequest(tx,()=>{
    const value=payload.result;
    if(!(value instanceof ArrayBuffer)||value.byteLength!==m.size)discard();
   });
  });
 });
}
export async function readPersistentAsset(key:string,maxBytes:number):Promise<ArrayBuffer|undefined>{
 if(!validKey(key))return undefined;
 const found=await transaction<{bytes?:ArrayBuffer;entry?:Meta;invalid?:true}|undefined>(undefined,(tx,result)=>{
  const meta=tx.objectStore("meta"),bytes=tx.objectStore("bytes");
  const request=meta.get(key);
  request.onsuccess=()=>safeRequest(tx,()=>{
   const m=request.result;
   // A normal missing meta record is a miss, never trusted bytes. Store
   // writers and eviction keep meta/payload in a single atomic transaction.
   if(m===undefined){
    // Detect an orphan key without copying a potentially oversized payload.
    const orphan=bytes.getKey(key);
    orphan.onsuccess=()=>safeRequest(tx,()=>{if(orphan.result!==undefined)result({invalid:true});});
    return;
   }
   if(!validMeta(m,key)||m.size>maxBytes){result({invalid:true});return;}
   const payload=bytes.get(key);
   payload.onsuccess=()=>safeRequest(tx,()=>{
    const value=payload.result;
    if(!(value instanceof ArrayBuffer)||value.byteLength!==m.size){result({invalid:true});return;}
    result({bytes:value,entry:m});
   });
  });
 },"readonly");
 if(found?.invalid)void discardInvalid(key,maxBytes);
 if(found?.bytes&&found.entry)touchLater(found.entry);
 return found?.bytes;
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
   const rows:Meta[]=[],touched=new Set<string>();
   for(const m of existing.result){
    if(!validMeta(m,m?.key)||!validKey(m.key)){meta.delete(m.key);payload.delete(m.key);continue;}
    if(m.key!==key){
     const current=recentMeta(m);
     if(current!==m)touched.add(m.key);
     rows.push(current);
    }
   }
   rows.sort((a,b)=>a.used-b.used||a.key.localeCompare(b.key));
   let total=bytes.byteLength+rows.reduce((sum,m)=>sum+m.size,0);
   while(rows.length+1>MAX_ENTRIES||total>CACHE_BYTES){
    const first=rows.shift();if(!first)break;
    total-=first.size;meta.delete(first.key);payload.delete(first.key);
   }
   // Persist surviving recent reads in the same atomic eviction transaction,
   // without making cache-hit readers wait for metadata writes.
   for(const row of rows)if(touched.has(row.key))meta.put(row);
   const generation=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
   meta.put({key,size:bytes.byteLength,used:Date.now(),generation} satisfies Meta);payload.put(bytes,key);
  });
 });
}
export function clearPersistentAssetCache():Promise<void>{
 return transaction<void>(undefined,tx=>{
  tx.objectStore("meta").clear();tx.objectStore("bytes").clear();
 });
}
