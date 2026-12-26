import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import * as T from "three";
import fs from "node:fs";
import {createHash} from "node:crypto";
const manifest=JSON.parse(fs.readFileSync(new URL("./kenney-manifest.json",import.meta.url),"utf8"));
const items=[
 ['coatrackstanding','衣帽架',1.7],['loungechair','休闲单椅',.88],['loungesofa','双人沙发',.86],['trashcan','收纳桶',.48],
 ['pottedplant','琴叶盆栽',1.05],['lamproundfloor','圆罩落地灯',1.62],['lampsquarefloor','方罩落地灯',1.55],
 ['bookcaseopenlow','开放矮书架',.93],['bookcaseclosedwide','宽体书柜',1.72],['sidetabledrawers','抽屉边柜',.65],
 ['tablecoffee','木质茶几',.45],['benchcushion','软垫长凳',.51]
];
const result={};
for(const [id,name,h] of items){
 const b=fs.readFileSync('kit/'+id+'.glb');
 const source=manifest.items[id];
 if(!source||createHash('sha256').update(b).digest('hex')!==source.sha256)
   throw Error("Unverified GLB "+id);
 const {scene}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'');
 const box=new T.Box3().setFromObject(scene),size=box.getSize(new T.Vector3());
 const data=[];
 scene.traverse(o=>{
  if(!o.isMesh)return;
  const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();
  g.applyMatrix4(o.matrixWorld);
  let mat=['wood','woodDark','plant','metal','lamp','carpet','_defaultMat','metalDark'].indexOf(o.material.name);
  for(let i=0;i<g.attributes.position.count;i++){
    const v=new T.Vector3().fromBufferAttribute(g.attributes.position,i).sub(box.min).divide(size);
    if(mat<0)throw Error('Unknown material '+o.material.name); data.push(...v.toArray().map(x=>Math.round(x*255)),mat);
  }
 });
 const w=+(size.x*h/size.y).toFixed(2),d=+(size.z*h/size.y).toFixed(2);
 console.log(id,w,d,h,data.length/12);
 result[id]={name,w:id==="benchcushion"?1.22:w,d:id==="benchcushion" ? .5 : d,h,mesh:Buffer.from(data).toString('base64')};
}
fs.writeFileSync('client/src/world/furniture/kenney.ts','// Kenney Furniture Kit, CC0 1.0. Normalized triangles and material IDs. See docs/world/11-furniture.md.\nexport const kit:Record<string,{name:string;w:number;d:number;h:number;mesh:string}>='+JSON.stringify(result,null,2)+';\n');
