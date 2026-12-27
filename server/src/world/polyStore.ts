// Server only: expose ids and verified metadata, never a bearer header or a remote file URL.
import {convertPolyMesh,POLY_BYTES,POLY_FACES} from "./polyMesh";
import type {PolyRow} from "./assets";
const idPattern=/^[A-Za-z0-9_-]{1,48}$/;
const source=(id:string)=>"https://poly.pizza/m/"+id;
const bad=(s:string):never=>{throw new Error(s);};
function named(v:unknown,max:number):v is string{
  return typeof v==="string"&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/u.test(v);
}
function info(r:any,scopedSearch=false):PolyRow|undefined{
  if(!r||!idPattern.test(typeof r.ID==="string"?r.ID:"")||
    !["CC0","CC0 1.0"].includes(r.Licence)||(r.Site!=="pizza"&&!(scopedSearch&&r.Site===undefined))||
    [r.Paid,r.paid,r.Premium,r.premium,r.Price,r.price,r.IsPaid,r.isPaid].some(x=>x!==undefined&&x!==false&&x!==0)||
    !named(r.Title,120)||!named(r.Creator?.Username,80)||!Number.isSafeInteger(r["Tri Count"])||
    r["Tri Count"]<=0||typeof r.Animated!=="boolean")return;
  return {id:r.ID,title:r.Title,author:r.Creator.Username,licence:"CC0 1.0",url:source(r.ID),triangles:r["Tri Count"],animated:r.Animated};
}
function staticFile(s:unknown,kind:"glb"|"image"){
  if(typeof s!=="string"||s.length>300)return bad("模型文件没有受支持的官方下载地址");
  let u:URL;try{u=new URL(s);}catch{return bad("官方资源地址无效");}
  if(u.origin!=="https://static.poly.pizza"||u.username||u.password||u.search||u.hash||
    !/^\/[A-Za-z0-9_-]{1,180}\.(glb|webp|png|jpe?g)$/i.test(u.pathname)||
    (kind==="glb")!==u.pathname.toLowerCase().endsWith(".glb"))return bad("拒绝未验证的模型或预览来源");
  return u;
}
function imageUri(b:Uint8Array){
  const magic=(...bytes:number[])=>bytes.every((n,i)=>b[i]===n);
  const mime=magic(137,80,78,71,13,10,26,10)?"image/png":magic(255,216,255)?"image/jpeg":
    magic(82,73,70,70)&&String.fromCharCode(...b.slice(8,12))==="WEBP"?"image/webp":bad("官方预览不是支持的图片");
  // Bound decoded pixels as well as wire bytes. Reject unknown containers and animated thumbnails.
  const dv=new DataView(b.buffer,b.byteOffset,b.byteLength);
  const ascii=(i:number,n:number)=>String.fromCharCode(...b.subarray(i,i+n));
  let w=0,h=0;
  if(mime==="image/png"&&b.length>=33&&ascii(12,4)==="IHDR"){w=dv.getUint32(16);h=dv.getUint32(20);}
  else if(mime==="image/webp"&&b.length>=30){
    const kind=ascii(12,4);
    if(kind==="VP8X"&&!(b[20]!&2)){w=1+b[24]!+(b[25]!<<8)+(b[26]!<<16);h=1+b[27]!+(b[28]!<<8)+(b[29]!<<16);}
    else if(kind==="VP8 "&&b[23]===0x9d&&b[24]===1&&b[25]===0x2a){w=dv.getUint16(26,true)&0x3fff;h=dv.getUint16(28,true)&0x3fff;}
    else if(kind==="VP8L"&&b[20]===0x2f){const packed=dv.getUint32(21,true);w=1+(packed&0x3fff);h=1+((packed>>>14)&0x3fff);}
  }else if(mime==="image/jpeg"){
    for(let i=2;i+9<b.length;){
      if(b[i]!==255)break;i++;while(i<b.length&&b[i]===255)i++;
      if(i+8>=b.length)break;const marker=b[i++]!,n=dv.getUint16(i);
      if(marker===0xda||marker===0xd9||n<2||i+n>b.length)break;
      if([0xc0,0xc1,0xc2].includes(marker)&&n>=8){h=dv.getUint16(i+3);w=dv.getUint16(i+5);break;}i+=n;
    }
  }
  if(!w||!h||w>2048||h>2048||w*h>2097152)return bad("官方预览图片尺寸或格式不受支持");
  let s="";for(let i=0;i<b.length;i+=4096)s+=String.fromCharCode(...b.subarray(i,i+4096));
  return "data:"+mime+";base64,"+btoa(s);
}
// Space action code cannot read process.env; the host must inject a key
// explicitly. Default stays unconfigured rather than guessing a secret source.
export function polyStore(key:()=>string|undefined=()=>undefined,fetcher:typeof fetch=globalThis.fetch){
  async function download(u:URL,limit:number):Promise<Uint8Array>{
    const token=key()?.trim();if(!token)return bad("Poly Pizza 实时商店未配置。内置家具仍可使用，无在线搜索结果。");
    if(typeof fetcher!=="function")return bad("当前服务端不支持访问 Poly Pizza；仍可使用内置家具。");
    const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000);
    let reader:ReturnType<NonNullable<Response["body"]>["getReader"]>|undefined;
    try{
      let res:Response;
      try{res=await fetcher(u,{method:"GET",headers:{"X-Auth-Token":token},redirect:"manual",signal:ctrl.signal});}
      catch{return bad(ctrl.signal.aborted?"Poly Pizza 请求超时，请重试":"无法连接 Poly Pizza，请检查服务端网络");}
      if(res.redirected||res.status>=300&&res.status<400){ctrl.abort();return bad("拒绝跟随官方资源的重定向");}
      if(res.status!==200){ctrl.abort();return bad(res.status===401||res.status===403?"Poly Pizza 未授权，请管理员检查服务端凭据":res.status===429?"Poly Pizza 限流，请稍后重试":res.status===402?"此请求需要付费；商店未继续":res.status===404?"Poly Pizza 上的模型或资源不存在":"Poly Pizza 暂不可用（HTTP "+res.status+"）");}
      const length=res.headers.get("content-length");
      const tooBig=()=>bad(limit===POLY_BYTES?"模型超过 2 MiB 下载上限":"官方响应超过允许大小");
      if(length&&(!/^\d+$/.test(length)||Number(length)>limit)){ctrl.abort();return tooBig();}
      if(!res.body)return bad("官方响应为空");
      const stream=res.body.getReader();reader=stream;let storage=new Uint8Array(Math.min(limit,Math.max(4096,Number(length)||0))),bytes=0;
      for(;;){
        let chunk;try{chunk=await stream.read();}catch{return bad(ctrl.signal.aborted?"Poly Pizza 请求超时，请重试":"下载中断，请重试");}
        if(chunk.done)break;
        bytes+=chunk.value.length;if(bytes>limit){ctrl.abort();await stream.cancel().catch(()=>{});return tooBig();}
        if(bytes>storage.length){const grown=new Uint8Array(Math.min(limit,Math.max(storage.length*2,bytes)));grown.set(storage);storage=grown;}
        storage.set(chunk.value,bytes-chunk.value.length);
      }
      return storage.subarray(0,bytes);
    }finally{clearTimeout(timer);reader?.releaseLock();}
  }
  const endpoint=(path:string)=>new URL("https://api.poly.pizza/v1.1/"+path);
  async function json(url:URL){
    const bytes=await download(url,512*1024);
    try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{return bad("官方 API 返回了无效数据");}
  }
  async function details(id:string){
    if(!idPattern.test(id))return bad("模型编号无效");
    const raw=await json(endpoint("model/"+id)),row=info(raw);
    if(!row||row.id!==id)return bad("未通过免费 CC0 家具资格复核，未下载资源");
    return {raw,row};
  }
  return {
    async search(keyword:string,page:number){
      keyword=keyword.trim();
      if(keyword.length>70||/[\u0000-\u001f/\\?#]/u.test(keyword)||/^\.+$/.test(keyword)||!Number.isInteger(page)||page<0||page>200)return bad("搜索词或页码无效");
      // Match the API client's query casing (not the public site's lic=1).
      const url=endpoint(keyword?"search/"+encodeURIComponent(keyword):"search");
      for(const [k,v] of Object.entries({license:"1",...(!keyword?{category:"4"}:{}),limit:"12",page:String(page),site:"pizza"}))url.searchParams.set(k,v);
      const raw=await json(url);
      if(!Array.isArray(raw?.results)||raw.results.length>32||!Number.isSafeInteger(raw.total)||raw.total<0)return bad("官方搜索响应格式异常");
      const rows:PolyRow[]=[],ids=new Set<string>();
      for(const item of raw.results){const row=info(item,true);if(row&&!ids.has(row.id)){rows.push(row);ids.add(row.id);}}
      return {rows,hasMore:page<200&&(page+1)*12<raw.total};
    },
    async preview(id:string){const {raw}=await details(id);return {image:imageUri(await download(staticFile(raw.Thumbnail,"image"),256*1024))};},
    async importModel(id:string){
      const {raw,row}=await details(id);
      if(row.animated)return bad("暂不支持动画或骨骼模型");
      if(row.triangles>POLY_FACES)return bad("模型超过 10000 个三角面，不自动减面");
      const {mesh,size,faces,rescaled}=convertPolyMesh(await download(staticFile(raw.Download,"glb"),POLY_BYTES));
      const {id:modelId,title,author,licence,url}=row;
      return {mesh,size,faces,rescaled,credit:{id:modelId,title,author,licence,url}};
    }
  };
}
