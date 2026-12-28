import * as THREE from "three";
import type {CardroomRoundView} from "../../../../server/src/games/cardroomProtocol";
import {FixedTableCamera,tableLayout,type TableViewport,type WorldCameraRestore} from "./cardroomView";
import type {CompiledExpansion} from "../../../../server/src/world/expansion";
export class CardroomTable {
 private fixed=new FixedTableCamera();
 readonly camera=new THREE.OrthographicCamera();
 private canvas:HTMLCanvasElement|null=null;
 private mesh:THREE.Mesh<THREE.PlaneGeometry,THREE.MeshBasicMaterial>|null=null;
 private texture:THREE.CanvasTexture|null=null;
 private id:string|null=null;
 private lastVersion=-1;
 private size="";
 constructor(private scene:THREE.Scene){}
 get active(){return this.fixed.active;}
 begin(r:CardroomRoundView,compiled:CompiledExpansion,restore:WorldCameraRestore,v:TableViewport){
  if(this.id===r.id){this.resize(v);this.update(r);return;}
  if(this.id)this.end();
  const layout=tableLayout(compiled,r.game,r.seatId);
  this.fixed.begin({roundId:r.id,layout,restore,viewport:v});
  this.id=r.id;this.resize(v);
  if(!this.mesh){
   const item=compiled.furniture.find(f=>f.id===layout.tableId)!;
   this.canvas=document.createElement("canvas");this.canvas.width=1024;this.canvas.height=512;
   this.texture=new THREE.CanvasTexture(this.canvas);this.texture.colorSpace=THREE.SRGBColorSpace;
   const [w,h,d]=item.asset.size.map(x=>x/1000) as [number,number,number];
   const mat=new THREE.MeshBasicMaterial({map:this.texture,transparent:false,side:THREE.DoubleSide});
   this.mesh=new THREE.Mesh(new THREE.PlaneGeometry(w-.14,d-.12),mat);
   this.mesh.name="cardroom-public-table";this.mesh.rotation.set(-Math.PI/2,0,0);
   this.mesh.rotateOnWorldAxis(new THREE.Vector3(0,1,0),layout.seats.find(s=>s.id===layout.seatId)!.yaw+Math.PI);
   this.mesh.position.set(layout.table[0],h+.017,layout.table[2]);this.scene.add(this.mesh);
  }
  this.update(r);
 }
 resize(v:TableViewport){
  const key=v.width+"x"+v.height;if(key===this.size)return;
  const p=this.fixed.resize(v);if(!p)return;this.size=key;
  const c=this.camera;c.left=p.left;c.right=p.rightEdge;c.top=p.top;c.bottom=p.bottom;c.near=p.near;c.far=p.far;
  c.position.set(...p.position);c.up.set(...p.up);c.lookAt(...p.target);c.updateProjectionMatrix();c.updateMatrixWorld(true);
 }
 update(r:CardroomRoundView){
  if(!this.mesh||!this.texture||!r.gameView||r.version===this.lastVersion)return;
  this.lastVersion=r.version;const g=r.gameView,c=this.canvas?.getContext("2d");if(!c)return;
  c.fillStyle=r.game==="poker"?"#245f4c":"#577f8d";c.fillRect(0,0,1024,512);
  c.strokeStyle="#b3d3bd";c.lineWidth=5;c.strokeRect(20,20,984,472);
  c.textAlign="center";c.font="bold 44px system-ui";c.fillStyle="#fff1cc";
  c.fillText(r.game==="poker"?"TEXAS · "+g.pot+" pts":"四川麻将 · 公共牌河",512,72);
  const board=r.game==="poker"?Array.from({length:5},(_,i)=>g.board[i]??"·"):g.board.slice(-24);
  const cols=r.game==="poker"?5:8,w=r.game==="poker"?155:106,h=r.game==="poker"?215:108;
  if(r.game==="mahjong"){
    const wall=(g as typeof g&{wallCount?:number}).wallCount??0;
    const count=Math.min(12,Math.ceil(wall/5));
    for(let i=0;i<count;i++){for(const x of [34,950]){c.fillStyle="#315b65";c.fillRect(x,92+i*30,39,24);c.strokeStyle="#dbe6cd";c.lineWidth=2;c.strokeRect(x,92+i*30,39,24);}}
  }
  board.forEach((face,i)=>{
    const row=Math.floor(i/cols),col=i%cols,count=Math.min(cols,board.length-row*cols),x=(1024-count*w)/2+col*w+5,y=100+row*h;
    c.fillStyle=face==="·"?"#386d61":"#fff8e2";c.fillRect(x,y,w-10,h-10);c.fillStyle=/[♥♦]/.test(face)?"#b53330":"#263c39";c.font="bold "+(r.game==="poker"?60:42)+"px system-ui";c.fillText(face,x+(w-10)/2,y+(h-10)/2+17);
  });
  if(r.game==="poker"){
   for(let i=0;i<Math.min(6,Math.ceil(g.pot/6));i++){const x=140+i*28;c.fillStyle=i%2?"#e7ca81":"#94bea8";c.beginPath();c.ellipse(x,391-i%3*8,22,13,0,0,Math.PI*2);c.fill();c.strokeStyle="#273e35";c.lineWidth=3;c.stroke();}
   c.font="bold 35px system-ui";c.fillStyle="#ffe4ac";c.fillText("本局免费积分  ·  "+g.phase,512,410);}
  this.texture.needsUpdate=true;
 }
 end(){
  if(this.id)this.fixed.end(this.id);
  this.id=null;this.size="";this.lastVersion=-1;
  if(this.mesh){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();this.mesh=null;}
  this.texture?.dispose();this.texture=null;this.canvas=null;
 }
}
