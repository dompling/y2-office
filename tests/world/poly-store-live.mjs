// Explicit opt-in only. No account creation, paid endpoints, purchases or writes.
import {registerWorldImports} from "./maps.mjs";
const h=registerWorldImports();
const {polyStore}=await import("../../server/src/world/polyStore.ts");h.deregister();
const [, , keyword, id]=process.argv;
if(!process.env.POLY_PIZZA_API_KEY||process.env.POLY_PIZZA_ALLOW_LIVE_SMOKE!=="1"||!keyword||!id){
 console.error("BLOCKED: needs a privately provisioned key, confirmation of free quota, a keyword and chosen free CC0 model ID; no request sent.");process.exitCode=2;
}else{
 try{
  const api=polyStore(()=>process.env.POLY_PIZZA_API_KEY),r=await api.search(keyword,0);
  const item=r.rows.find(row=>row.id===id);
  if(!item)throw Error("在查询首页未找到指定的免费 CC0 模型；没有请求文件。");
  const p=await api.preview(id),a=await api.importModel(id);
  if(!p.image.startsWith("data:image/")||a.credit.id!==id||a.faces<=0||!a.mesh)throw Error("预览或导入校验失败");
  console.log(JSON.stringify({status:"verified-live-provider",id,title:item.title,author:item.author,license:a.credit.licence,
   source:a.credit.url,faces:a.faces,mm:a.size,localMeshChars:a.mesh.length}));
 }catch(e){console.error("FAIL:",e instanceof Error?e.message:"请求失败");process.exitCode=1;}
}
