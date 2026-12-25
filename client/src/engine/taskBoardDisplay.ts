import * as THREE from "three";
import type {CurrentStatus,TaskBoardPriority,TaskBoardRow,TaskBoardSurface} from "./taskBoardData";

const statusText:Record<CurrentStatus,string>={discussing:"讨论中",concluded:"已出结论",boss_doing:"老板开发中"};
const priorityText:Record<TaskBoardPriority,string>={low:"不急",normal:"普通",high:"重要",urgent:"十万火急"};
const statusColor:Record<CurrentStatus,string>={discussing:"#84c5fa",concluded:"#f5c67a",boss_doing:"#82e2ba"};
const W=1280,H=480,MAX_ROWS=3;
const font='"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif';
function ellipsis(g:CanvasRenderingContext2D,text:string,width:number){
 const value=text.replace(/\s+/g," ").trim().slice(0,512);
 if(g.measureText(value).width<=width)return value;
 const chars=Array.from(value);
 while(chars.length&&g.measureText(chars.join("")+"…").width>width)chars.pop();
 return chars.join("")+"…";
}
function draw(g:CanvasRenderingContext2D,rows:readonly TaskBoardRow[]|undefined){
 g.fillStyle="#152b40";g.fillRect(0,0,W,H);
 g.fillStyle="#243d54";g.fillRect(0,0,W,90);
 g.textBaseline="middle";g.textAlign="left";
 g.fillStyle="#f1dbb3";g.font=`bold 42px ${font}`;g.fillText("当前任务",42,45);
 g.textAlign="right";g.fillStyle="#dfecf6";g.font=`28px ${font}`;
 g.fillText(rows?`共 ${rows.length} 项 · 点击查看全部`:"正在等待任务数据",W-42,45);
 g.textAlign="left";
 if(!rows?.length){
  g.textAlign="center";g.fillStyle="#f5f0e4";g.font=`bold 46px ${font}`;
  g.fillText(rows?"暂无未完成任务":"正在等待任务数据",W/2,255);
  g.fillStyle="#b8cbd9";g.font=`28px ${font}`;g.fillText("点击任务板查看详情",W/2,322);
  return;
 }
 for(const [i,t] of rows.slice(0,MAX_ROWS).entries()){
  const y=103+i*117;
  g.fillStyle=i%2===0?"#203a50":"#1d344a";g.fillRect(28,y,W-56,106);
  g.fillStyle=statusColor[t.status];g.fillRect(28,y,6,106);
  g.fillStyle="#f5f0e4";g.font=`bold 39px ${font}`;
  g.fillText(ellipsis(g,t.title,850),56,y+34);
  g.fillStyle="#b8cbd9";g.font=`29px ${font}`;
  g.fillText(`#${t.id} · ${priorityText[t.priority]}`,56,y+79);
  g.fillStyle=statusColor[t.status];g.font=`bold 32px ${font}`;g.textAlign="right";
  g.fillText(statusText[t.status],W-56,y+53);g.textAlign="left";
 }
 if(rows.length>MAX_ROWS){
  g.fillStyle="#f1dbb3";g.font=`22px ${font}`;
  g.fillText(`另外 ${rows.length-MAX_ROWS} 项 · 点击查看全部`,42,H-13);
 }
}

type Mounted={floor:number;mesh:THREE.Mesh;original:THREE.Material};
/** Share one texture across both floors, retain the original material until
 * scene disposal. No new geometry, no permanent mutation of bundled art. */
export class TaskBoardDisplay {
 readonly meshes:THREE.Mesh[];
 private mounted:Mounted[]=[];
 private texture:THREE.CanvasTexture|null=null;
 private material:THREE.MeshBasicMaterial|null=null;
 private ctx:CanvasRenderingContext2D|null=null;
 private previous:readonly TaskBoardRow[]|undefined|null=null;
 private signature="";
 private disposed=false;
 private repaints=0;
 private shown=0;
 private total:number|null=null;
 constructor(root:THREE.Object3D,surfaces:readonly TaskBoardSurface[]){
  const nodes:THREE.Mesh[]=[];
  root.traverse(o=>{if(o instanceof THREE.Mesh)nodes.push(o);});
  for(const s of surfaces){
   const match=nodes.filter(o=>o.name===s.meshName&&!Array.isArray(o.material)&&o.material.name===s.material);
   if(match.length===1&&match[0]&&!Array.isArray(match[0].material))
    this.mounted.push({floor:s.floor,mesh:match[0],original:match[0].material});
  }
  this.meshes=this.mounted.map(r=>r.mesh);
  if(!this.mounted.length)return;
  const canvas=document.createElement("canvas");canvas.width=W;canvas.height=H;
  this.ctx=canvas.getContext("2d");if(!this.ctx)return;
  const tex=new THREE.CanvasTexture(canvas);
  // glTF artwork's UV top is zero, unlike a default Three.js plane.
  tex.flipY=false;tex.colorSpace=THREE.SRGBColorSpace;
  this.texture=tex;
  this.material=new THREE.MeshBasicMaterial({map:tex,color:0xffffff,toneMapped:false});
  this.material.name="Y2LiveTaskBoard";
  for(const item of this.mounted)item.mesh.material=this.material;
 }
 update(rows:readonly TaskBoardRow[]|undefined):boolean{
  if(this.disposed||!this.ctx||!this.texture||this.previous===rows)return false;
  this.previous=rows;
  const visible=rows?.slice(0,MAX_ROWS);
  const signature=JSON.stringify([rows?.length??null,visible??null]);
  if(signature===this.signature)return false;
  this.signature=signature;this.total=rows?.length??null;this.shown=visible?.length??0;
  draw(this.ctx,rows);this.texture.needsUpdate=true;this.repaints++;return true;
 }
 snapshot(){return {floors:this.mounted.map(x=>x.floor),mounted:!!this.material,repaints:this.repaints,total:this.total,shown:this.shown};}
 dispose(){
  if(this.disposed)return;
  this.disposed=true;
  for(const m of this.mounted)m.mesh.material=m.original;
  this.material?.dispose();this.texture?.dispose();
 }
}
