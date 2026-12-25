// Inspect an already-produced client artifact, not the private SDK builder.
import {resolve,relative,dirname,isAbsolute} from "node:path";
import {readFileSync,statSync} from "node:fs";
const [dir,entry,...extra]=process.argv.slice(2);
if(!dir||!entry||extra.length)throw Error("Usage: bun scripts/check-startup-delivery.mjs <actual-client-bundle-dir> <entry-js-relative-path>");
const root=resolve(dir),transpiler=new Bun.Transpiler({loader:"js"});
const seen=new Set(),pending=[resolve(root,entry)],dynamic=new Set();
let bytes=0;
function check(path){
 const rel=relative(root,path);
 if(rel.startsWith("..")||isAbsolute(rel)||!statSync(path).isFile())throw Error("Missing or outside artifact: "+rel);
 return rel;
}
while(pending.length){
 const path=pending.pop();if(seen.has(path))continue;
 check(path);seen.add(path);
 const raw=readFileSync(path,"utf8");bytes+=Buffer.byteLength(raw);
 for(const imp of transpiler.scanImports(raw)){
  if(imp.kind!=="import-statement"&&imp.kind!=="dynamic-import")continue;
  if(!imp.path.startsWith("./")&&!imp.path.startsWith("../")){
   if(imp.kind==="import-statement")throw Error("Unresolved/external static import: "+imp.path);
   continue;
  }
  const resolved=resolve(dirname(path),imp.path);
  if(imp.kind==="dynamic-import"){dynamic.add(check(resolved));continue;}
  pending.push(resolved);
 }
}
const all=new Set(seen),reachable=[...dynamic].map(x=>resolve(root,x)),lazyFiles=new Set(dynamic);
while(reachable.length){
 const path=reachable.pop();if(all.has(path))continue;
 check(path);all.add(path);
 for(const imp of transpiler.scanImports(readFileSync(path,"utf8"))){
  if(!["import-statement","dynamic-import"].includes(imp.kind)||!/^\.\.?\//.test(imp.path)||!imp.path.endsWith(".js"))continue;
  const to=resolve(dirname(path),imp.path);
  if(imp.kind==="dynamic-import")lazyFiles.add(relative(root,to));
  reachable.push(to);
 }
}
console.log(JSON.stringify({entry,staticBytes:bytes,staticFiles:[...seen].map(x=>relative(root,x)),directDynamicImports:[...dynamic],
 reachableJs:all.size,independentLazyModules:[...lazyFiles],namedPayloadModules:[...lazyFiles].filter(x=>/payload-/.test(x)).length},null,2));
if(bytes>128*1024||dynamic.size===0)throw Error("Heavy startup entry: SDK artifact is not verified to split the bootstrap (limit 128 KiB unencoded)");
