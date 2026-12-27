// Server-only bounded GLB decoder for Poly Pizza. No loaders, codecs, scripts or resource URLs.
import type {Vec3} from "./blueprint";

export const POLY_BYTES=2*1024*1024, POLY_FACES=10000;
const bad=(message:string):never=>{throw Error(message);};
function requireValue(ok:unknown,message="GLB 数据结构或索引无效"):asserts ok{if(!ok)bad(message);}
const whole=(n:unknown,max:number)=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0&&n<=max;
const rgb=[0xbf905e,0x684637,0x618553,0x424c49,0xffdda0,0xb96c50,0xc8b597,0x31383e];
const linear=(n:number)=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4;
const palette=rgb.map(p=>[16,8,0].map(i=>linear(((p>>i)&255)/255)));
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const finite=(v:unknown,n:number):v is number[]=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
function mul(a:number[],b:number[]){
  const c=Array<number>(16).fill(0);
  for(let x=0;x<4;x++)for(let y=0;y<4;y++)for(let k=0;k<4;k++)
    c[x*4+y]=c[x*4+y]!+a[k*4+y]!*b[x*4+k]!;
  return c;
}
function transform(n:any){
  if(n.matrix!==undefined){
    const m=n.matrix;
    requireValue(finite(m,16)&&![n.scale,n.translation,n.rotation].some(v=>v!==undefined)&&m[3]===0&&m[7]===0&&m[11]===0&&m[15]===1,"无效的节点矩阵");
    return m;
  }
  const p=n.translation??[0,0,0],q=n.rotation??[0,0,0,1],s=n.scale??[1,1,1];
  requireValue(finite(p,3)&&finite(q,4)&&finite(s,3)&&Math.abs(Math.hypot(...q)-1)<.002,"无效的平移、旋转或缩放");
  const [x,y,z,w]=q as [number,number,number,number];
  const m=[1-2*y*y-2*z*z,2*x*y+2*w*z,2*x*z-2*w*y,0,
    2*x*y-2*w*z,1-2*x*x-2*z*z,2*y*z+2*w*x,0,2*x*z+2*w*y,2*y*z-2*w*x,1-2*x*x-2*y*y,0,
    p[0]!,p[1]!,p[2]!,1];
  for(let k=0;k<9;k++)m[Math.floor(k/3)*4+k%3]=m[Math.floor(k/3)*4+k%3]!*s[Math.floor(k/3)]!;
  return m;
}

export function convertPolyMesh(file:Uint8Array):{size:Vec3;mesh:string;faces:number;rescaled:boolean}{
  requireValue(file.byteLength<=POLY_BYTES,"模型超过 2 MiB 下载上限");
  const v=new DataView(file.buffer,file.byteOffset,file.byteLength),u=(at:number)=>v.getUint32(at,true);
  requireValue(file.length>=32&&u(0)===0x46546c67&&u(4)===2&&u(8)===file.length&&u(16)===0x4e4f534a,"需要完整的 GLB 2.0 文件");
  const js=u(12),start=28+js;
  requireValue(js>0&&js<=512*1024&&js%4===0&&start<=file.length&&u(start-4)===0x004e4942&&start+u(start-8)===file.length,"GLB 分块或大小无效");
  let doc:any;
  try{doc=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(file.subarray(20,20+js)));}catch{bad("模型描述不是有效 JSON");}
  requireValue(doc?.asset?.version==="2.0"&&doc.buffers?.length===1&&Array.isArray(doc.accessors)&&Array.isArray(doc.bufferViews)&&Array.isArray(doc.meshes)&&Array.isArray(doc.nodes));
  const len=doc.buffers[0]?.byteLength;
  requireValue(whole(len,file.length-start)&&len>0&&file.length-start-len<4);
  if(doc.images?.length||doc.textures?.length)bad("此模型含贴图；当前仅支持无贴图的材质色和顶点色");
  if(doc.animations?.length||doc.skins?.length)bad("暂不支持动画或骨骼模型");
  const scan=(o:any,depth:number)=>{
    requireValue(depth<=32,"模型描述嵌套过深");
    if(!o||typeof o!=="object")return;
    for(const [k,value] of Object.entries(o)){
      if(k.endsWith("Texture"))bad("此模型引用贴图，不能按无贴图家具导入");
      if(k==="uri")bad("拒绝含外部资源或内嵌 URI 的模型");
      if(k==="sparse"||k==="targets"||k==="skin")bad("暂不支持稀疏、蒙皮或形变模型");
      if(k==="extensions"&&Object.keys(value??{}).some(x=>x!=="KHR_materials_unlit")||
        (k==="extensionsRequired"||k==="extensionsUsed")&&(!Array.isArray(value)||value.some(x=>x!=="KHR_materials_unlit")))bad("模型使用了不支持的扩展或压缩");
      scan(value,depth+1);
    }
  };
  scan(doc,0);
  requireValue(doc.nodes.length>0&&doc.nodes.length<=512&&doc.meshes.length<=512&&doc.accessors.length<=4096&&doc.bufferViews.length<=4096,"模型结构过大");
  function reader(id:number,kind:"position"|"color"|"index"){
    requireValue(whole(id,doc.accessors.length-1));
    const a=doc.accessors[id],vw=doc.bufferViews[a?.bufferView],t=a?.componentType;
    requireValue(a&&whole(a.bufferView,doc.bufferViews.length-1)&&vw?.buffer===0&&whole(a.count,30000)&&a.count>0);
    const comps=a.type==="SCALAR"?1:a.type==="VEC3"?3:a.type==="VEC4"?4:0;
    const width=t===5121?1:t===5123?2:t===5125||t===5126?4:0;
    requireValue(kind==="index"?comps===1&&[5121,5123,5125].includes(t)&&!a.normalized:
      kind==="position"?comps===3&&t===5126&&!a.normalized:
      (comps===3||comps===4)&&(t===5126&&!a.normalized||(t===5121||t===5123)&&a.normalized===true),"模型顶点或颜色格式不支持");
    const base=vw.byteOffset??0,offset=a.byteOffset??0,stride=vw.byteStride??width*comps;
    requireValue([base,offset,vw.byteLength].every(n=>whole(n,len))&&whole(stride,252)&&stride>=width*comps&&base+vw.byteLength<=len&&offset+stride*(a.count-1)+width*comps<=vw.byteLength);
    return {count:a.count,comps,at(i:number,k=0){
      requireValue(whole(i,a.count-1)&&k<comps);
      const p=start+base+offset+stride*i+width*k;
      const value=t===5126?v.getFloat32(p,true):width===1?v.getUint8(p):width===2?v.getUint16(p,true):v.getUint32(p,true);
      requireValue(Number.isFinite(value),"顶点包含非有限数值");
      return a.normalized?value/(width===1?255:65535):value;
    }};
  }
  const coords=new Float64Array(POLY_FACES*9),colors=new Uint8Array(POLY_FACES*3);
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  const seen=new Set<number>();let count=0;
  function walk(id:number,parent:number[],depth:number){
    requireValue(depth<=40&&whole(id,doc.nodes.length-1)&&!seen.has(id),"节点层级循环、重复或过深");seen.add(id);
    const n=doc.nodes[id];requireValue(n&&typeof n==="object");
    const m=mul(parent,transform(n));
    const determinant=m[0]!*(m[5]!*m[10]!-m[6]!*m[9]!)-m[4]!*(m[1]!*m[10]!-m[2]!*m[9]!)+m[8]!*(m[1]!*m[6]!-m[2]!*m[5]!);
    requireValue(m.every(Number.isFinite)&&Number.isFinite(determinant)&&determinant!==0,"节点变换不可用");
    if(n.mesh!==undefined){
      requireValue(whole(n.mesh,doc.meshes.length-1));
      const ps=doc.meshes[n.mesh]?.primitives;requireValue(Array.isArray(ps)&&ps.length>0&&ps.length<=512);
      for(const p of ps){
        requireValue((p.mode??4)===4,"仅支持三角形网格");
        const pos=reader(p.attributes?.POSITION,"position"),idx=p.indices===undefined?null:reader(p.indices,"index"),
          col=p.attributes?.COLOR_0===undefined?null:reader(p.attributes.COLOR_0,"color");
        requireValue(!col||col.count===pos.count);
        const nvert=idx?.count??pos.count;
        requireValue(nvert%3===0&&count+nvert<=POLY_FACES*3,"模型超过 10000 个三角面或三角形不完整");
        if(p.material!==undefined)requireValue(Array.isArray(doc.materials)&&whole(p.material,doc.materials.length-1),"模型材质索引无效");
        const mat=p.material===undefined?{}:doc.materials?.[p.material];requireValue(mat&&typeof mat==="object");
        const color=mat.pbrMetallicRoughness?.baseColorFactor??[1,1,1,1];
        requireValue(finite(color,4)&&color.every(b=>b>=0&&b<=1),"模型材质色值无效");
        requireValue((mat.alphaMode??"OPAQUE")==="OPAQUE"&&color[3]===1,"暂不支持透明材质");
        for(let i=0;i<nvert;i++){
          const ord=determinant<0?(i%3===1?i+1:i%3===2?i-1:i):i;
          const j=idx?idx.at(ord):ord,x=pos.at(j),y=pos.at(j,1),z=pos.at(j,2);
          const channels:number[]=[];
          for(let k=0;k<3;k++){
            const value=m[k]!*x+m[4+k]!*y+m[8+k]!*z+m[12+k]!;
            requireValue(Number.isFinite(value)&&Math.abs(value)<=1e8,"模型坐标超出范围");
            min[k]=Math.min(min[k]!,value);max[k]=Math.max(max[k]!,value);coords[count*3+k]=value;
            const c=col?col.at(j,k):1;requireValue(c>=0&&c<=1,"顶点色值无效");channels.push(color[k]!*c);
          }
          requireValue(!col||col.comps<4||col.at(j,3)===1,"暂不支持透明顶点色");
          let best=Infinity,slot=0;
          for(let k=0;k<palette.length;k++){
            const a=palette[k]!,d=(a[0]!-channels[0]!)**2+(a[1]!-channels[1]!)**2+(a[2]!-channels[2]!)**2;
            if(d<best){best=d;slot=k;}
          }
          colors[count++]=slot;
        }
      }
    }
    if(n.children!==undefined){requireValue(Array.isArray(n.children));for(const child of n.children)walk(child,m,depth+1);}
  }
  const roots=doc.scenes?.[doc.scene??0]?.nodes;requireValue(Array.isArray(roots)&&roots.length>0,"GLB 缺少可展示的场景");
  for(const id of roots)walk(id,identity,0);
  requireValue(count>0,"没有可用三角网格");
  const span=max.map((n,k)=>n-min[k]!),longest=Math.max(...span);
  requireValue(longest>0&&Number.isFinite(longest),"模型没有有效尺寸");
  const scale=Math.min(1,3/longest),size=span.map(n=>Math.round(1000*n*scale)) as Vec3;
  requireValue(size.every(n=>n>=10&&n<=3000),"家具换算后每边需在 10–3000 毫米之间");
  const bytes=new Uint8Array(count*4);
  for(let i=0;i<count;i++){
    for(let k=0;k<3;k++)bytes[i*4+k]=Math.round(255*(coords[i*3+k]!-min[k]!)/span[k]!);
    bytes[i*4+3]=colors[i]!;
  }
  // Short chunks keep the JS call stack bounded for the 10k-face limit.
  let binary="";for(let k=0;k<bytes.length;k+=4096)binary+=String.fromCharCode(...bytes.subarray(k,k+4096));
  return {mesh:btoa(binary),size,faces:count/3,rescaled:scale<1};
}
