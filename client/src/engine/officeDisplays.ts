import * as THREE from "three";

export interface OfficeDisplayProfile {material:string;expectedCount:number}
const W=640,H=352,CADENCE_MS=850,NEAR_METRES=6;
type Variant={ctx:CanvasRenderingContext2D;texture:THREE.CanvasTexture;material:THREE.MeshBasicMaterial;phase:number;repaints:number};
type Mounted={mesh:THREE.Mesh;original:THREE.Material;variant:number};
const themes=[
 {title:"STUDIO / EDITOR",accent:"#86d3e7",base:"#172738",panel:"#21364a"},
 {title:"STUDIO / DESK",accent:"#f6ba88",base:"#283549",panel:"#35475c"},
 {title:"STUDIO / ACTIVITY",accent:"#b5ddba",base:"#17363c",panel:"#25464b"},
] as const;
function draw(g:CanvasRenderingContext2D,variant:number,phase:number){
 const t=themes[variant]!;
 const rect=(color:string,x:number,y:number,w:number,h:number)=>{g.fillStyle=color;g.fillRect(x,y,w,h);};
 const label=(color:string,size:number,text:string,x:number,y:number)=>{g.fillStyle=color;g.font=`bold ${size}px system-ui,sans-serif`;g.fillText(text,x,y);};
 rect(t.base,0,0,W,H);rect(t.panel,0,0,W,42);
 for(let i=0;i<3;i++){g.beginPath();g.fillStyle=["#f2ad9c","#f2d6a0",t.accent][i]!;g.arc(17+i*19,21,5,0,2*Math.PI);g.fill();}
 label("#e7e9e9",19,t.title,85,28);
 // Decorative abstract UI only. No task, model response, user or AI output.
 rect(t.panel,0,49,112,269);
 for(let i=0;i<5;i++){rect(i===variant?t.accent:"#587384",13,67+i*39,8,18);rect("#92a9b3",30,72+i*39,60-i%3*9,8);}
 if(variant===0){
  for(let i=0;i<8;i++){const x=132+(i%3)*19;rect("#6a879b",121,68+i*28,7,4);
   rect(i%2?t.accent:"#d6c1aa",x,62+i*28,75+((i*53)%96),8);
   rect("#7c9fb5",x+140,62+i*28,48+(i*31)%115,8);}
  rect(t.accent,132+(phase%4)*46,292,9,20);
 }else if(variant===1){
  for(let i=0;i<3;i++){const x=126+i*168;rect(t.panel,x,64,152,232);rect(t.accent,x+14,77,82,8);
   for(let j=0;j<3;j++){const y=107+j*53;rect("#465a6b",x+12,y,124,40);rect("#bdc5c7",x+21,y+10,56+(j%2)*20,5);rect(j===(phase+i)%3?t.accent:"#7899a7",x+21,y+25,83,3);}}
 }else{
  rect(t.panel,126,64,486,232);
  for(let i=0;i<5;i++)rect("#3e6267",145,92+i*44,446,1);
  for(let i=0;i<15;i++){const height=34+((i*37+phase*13)%140);rect(i%3===0?t.accent:"#729d9d",148+i*29,274-height,19,height);}
 }
 rect(t.panel,0,324,W,28);label("#a5c0c6",13,"VISUAL DEMO",14,343);
 rect(t.accent,490,334,36+(phase%6)*17,7);
}
function visible(mesh:THREE.Mesh,camera:THREE.Camera,frustum:THREE.Frustum,position:THREE.Vector3){
 for(let p:THREE.Object3D|null=mesh;p;p=p.parent)if(!p.visible)return false;
 if(!camera.layers.test(mesh.layers))return false;
 mesh.geometry.computeBoundingBox();
 const centre=mesh.geometry.boundingBox?.getCenter(new THREE.Vector3());
 if(!centre)return false;
 centre.applyMatrix4(mesh.matrixWorld);
 if(centre.distanceToSquared(position)>NEAR_METRES*NEAR_METRES||!frustum.intersectsObject(mesh))return false;
 const n=mesh.geometry.getAttribute("normal");
 if(!n||!n.count)return false;
 const normal=new THREE.Vector3().fromBufferAttribute(n,0).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld));
 return normal.dot(position.clone().sub(centre))>0;
}
/** The source panels, geometry and picking remain in the building. Replace
 * their materials only while mounted. Three shared canvases, bounded cadence,
 * no external content, no per-frame allocation or texture upload. */
export class OfficeDisplays {
 readonly meshes:THREE.Mesh[]=[];
 private mounted:Mounted[]=[];
 private variants:Variant[]=[];
 private lastCheck=-Infinity;
 private near=0;
 private disposed=false;
 private paused=true;
 constructor(root:THREE.Object3D,profile:OfficeDisplayProfile){
  const candidates:THREE.Mesh[]=[];
  root.traverse(o=>{if(o instanceof THREE.Mesh&&!Array.isArray(o.material)&&o.material.name===profile.material)candidates.push(o);});
  if(candidates.length!==profile.expectedCount)return;
  for(let i=0;i<themes.length;i++){
   const canvas=document.createElement("canvas");canvas.width=W;canvas.height=H;
   const ctx=canvas.getContext("2d");if(!ctx){this.dispose();return;}
   draw(ctx,i,0);
   const texture=new THREE.CanvasTexture(canvas);texture.flipY=false;texture.colorSpace=THREE.SRGBColorSpace;
   const material=new THREE.MeshBasicMaterial({map:texture,color:0xffffff,toneMapped:false});
   material.name="Y2OfficeDisplay_"+i;
   this.variants.push({ctx,texture,material,phase:0,repaints:1});
  }
  for(const [i,mesh] of candidates.entries()){
   if(Array.isArray(mesh.material))continue;
   const variant=i%this.variants.length;
   this.mounted.push({mesh,original:mesh.material,variant});
   this.meshes.push(mesh);mesh.material=this.variants[variant]!.material;
  }
 }
 update(camera:THREE.Camera,now:number,paused:boolean):boolean{
  if(this.disposed||!this.mounted.length)return false;
  if(paused){const changed=!this.paused||this.near!==0;this.paused=true;this.near=0;return changed;}
  if(now-this.lastCheck<CADENCE_MS&&!this.paused)return false;
  this.lastCheck=now;this.paused=false;
  camera.updateMatrixWorld(true);
  const position=camera.getWorldPosition(new THREE.Vector3());
  const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const active=new Set<number>();this.near=0;
  for(const item of this.mounted){
   if(visible(item.mesh,camera,frustum,position)){this.near++;active.add(item.variant);}
  }
  for(const index of active){const v=this.variants[index]!;v.phase=(v.phase+1)%60;draw(v.ctx,index,v.phase);v.texture.needsUpdate=true;v.repaints++;}
  return true;
 }
 snapshot(){return {mounted:this.meshes.length,sharedTextures:this.variants.length,near:this.near,paused:this.paused,repaints:this.variants.map(x=>x.repaints)};}
 dispose(){
  if(this.disposed)return;this.disposed=true;
  for(const m of this.mounted)m.mesh.material=m.original;
  for(const v of this.variants){v.material.dispose();v.texture.dispose();}
 }
}
