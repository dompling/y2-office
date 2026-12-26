import type {Asset} from "../domain/assets";
import type {Vec3} from "../domain/blueprint";

// Accept only a baked, untextured, single-mesh GLB. Never dispatch URLs,
// extension codecs or node behaviours. Persist normalized triangles only.
export const MAX_GLB=2*1024*1024;
export function importStatic(buffer:ArrayBuffer,id:string):Asset{
  const v=new DataView(buffer);
  function check(ok:unknown):asserts ok{
    if(!ok)throw Error("仅支持 2 MB 内、已应用变换的单网格静态 GLB，请检查尺寸、索引与外部引用");
  }
  const u=(p:number)=>v.getUint32(p,true);
  check(buffer.byteLength>=32&&buffer.byteLength<=MAX_GLB&&u(0)===0x46546c67&&u(4)===2&&
    u(8)===buffer.byteLength&&u(16)===0x4e4f534a);
  const jsonSize=u(12),start=28+jsonSize;
  check(jsonSize>0&&jsonSize%4===0&&start<=buffer.byteLength&&u(start-4)===0x004e4942&&
    start+u(start-8)===buffer.byteLength);
  const doc=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(new Uint8Array(buffer,20,jsonSize)),(k,value)=>{
    check(!["uri","extensions","extensionsRequired","extensionsUsed","scripts","sparse","targets","skin",
      "skins","animations","textures","images","cameras","children"].includes(k));
    return value;
  });
  check(doc?.asset?.version==="2.0"&&Array.isArray(doc.buffers)&&doc.buffers.length===1&&
    Array.isArray(doc.meshes)&&doc.meshes.length===1&&Array.isArray(doc.nodes)&&doc.nodes.length===1&&
    doc.nodes[0]?.mesh===0&&!["matrix","rotation","scale","translation"].some(k=>k in doc.nodes[0])&&
    Array.isArray(doc.accessors)&&Array.isArray(doc.bufferViews));
  const len=doc.buffers[0]?.byteLength;
  check(Number.isSafeInteger(len)&&len>0&&len<=buffer.byteLength-start&&buffer.byteLength-start-len<4);
  const ps=doc.meshes[0]?.primitives;
  check(Array.isArray(ps)&&ps.length>0&&ps.length<=64);
  function reader(id:number,position:boolean){
    check(Number.isSafeInteger(id)&&id>=0);
    const a=doc.accessors[id];
    check(a&&Number.isSafeInteger(a.bufferView)&&a.bufferView>=0&&Number.isSafeInteger(a.count)&&a.count>0&&a.count<=30000&&!a.normalized);
    const view=doc.bufferViews[a.bufferView],t=a.componentType;
    check(view&&view.buffer===0&&(position?t===5126&&a.type==="VEC3":[5121,5123,5125].includes(t)&&a.type==="SCALAR"));
    const unit=position?12:t===5121?1:t===5123?2:4;
    const base=view.byteOffset??0,off=a.byteOffset??0,step=view.byteStride??unit;
    check([base,off,step,view.byteLength].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=len)&&
      step>=unit&&step<=252&&base+view.byteLength<=len&&off+step*(a.count-1)+unit<=view.byteLength);
    return {count:a.count,read(i:number,k=0){
      check(i>=0&&i<a.count);
      const p=start+base+off+i*step;
      return position?v.getFloat32(p+4*k,true):unit===1?v.getUint8(p):unit===2?v.getUint16(p,true):u(p);
    }};
  }
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity],coords:number[]=[];
  for(const p of ps){
    check((p.mode??4)===4);
    const pos=reader(p.attributes?.POSITION,true),idx=p.indices===undefined?null:reader(p.indices,false);
    const count=idx?.count??pos.count;
    check(count%3===0&&coords.length+count*3<=90000);
    for(let i=0;i<count;i++){
      const n=idx?idx.read(i):i;
      for(let k=0;k<3;k++){
        const val=pos.read(n,k);
        check(Number.isFinite(val));
        min[k]=Math.min(min[k]!,val);max[k]=Math.max(max[k]!,val);coords.push(val);
      }
    }
  }
  const size=max.map((m,i)=>Math.round(1000*(m-min[i]!))) as Vec3;
  check(size.every(n=>n>=10&&n<=3000));
  let bytes="";
  for(const [i,val] of coords.entries()){
    const k=i%3;
    bytes+=String.fromCharCode(Math.round((val-min[k]!)*255/(max[k]!-min[k]!)));
    if(k===2)bytes+=String.fromCharCode(6);
  }
  return {source:"local",version:1,id,size,mesh:btoa(bytes)};
}
