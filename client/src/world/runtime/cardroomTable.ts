import * as THREE from "three";
import {drawCardroomBoard} from "./cardroomArt";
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
  drawCardroomBoard(c,{game:r.game,board:g.board,pot:g.pot,phase:g.phase,wallCount:(g as typeof g&{wallCount?:number}).wallCount});
  this.texture.needsUpdate=true;
 }
 end(){
  if(this.id)this.fixed.end(this.id);
  this.id=null;this.size="";this.lastVersion=-1;
  if(this.mesh){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();this.mesh=null;}
  this.texture?.dispose();this.texture=null;this.canvas=null;
 }
}
