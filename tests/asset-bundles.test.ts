import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import zlib from "node:zlib";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { PreparedAssets } from "../client/src/engine/preparedAssets";
import { disposeObjectTrees } from "../client/src/plugins/disposal";
import { MAP_PLUGINS, mapDiagnostics } from "../client/src/maps";
import { pluginRegistry } from "../client/src/plugins";
import { mintTemplate, rolePlugins } from "../client/src/plugins/characters";
import { applyMapArtDirection, DEFAULT_MAP_HUD_PALETTE, mapHudPalette, validateMapArtDirection } from "../client/src/engine/mapArtDirection";
import { MapPackIndex } from "../client/src/plugins/mapPack";
import { AssetSession, assetCacheStats, clearAssetCache } from "../client/src/plugins/assetRuntime";
import { mountSceneObject } from "../client/src/plugins/sceneObjectsRuntime";
import type { AssetResource } from "../client/src/plugins/types";
Object.defineProperty(globalThis,"location",{value:new URL("https://fixture.local/"),configurable:true});
Object.defineProperty(globalThis,"self",{value:globalThis,configurable:true});
function readResource(resource:AssetResource):Buffer {
  return fs.readFileSync(new URL(resource.url,import.meta.url));
}
function doc(resource:AssetResource){
  const buf=zlib.gunzipSync(readResource(resource));
  assert.equal(buf.subarray(0,4).toString(),"glTF");
  assert.equal(buf.readUInt32LE(8),buf.length);
  return JSON.parse(buf.subarray(20,20+buf.readUInt32LE(12)).toString());
}
test("four actual model bundles expose all required node addresses using Three name sanitation",()=>{
  assert.equal(MAP_PLUGINS.length,4,JSON.stringify(mapDiagnostics));assert.deepEqual(mapDiagnostics,[]);
  for(const map of MAP_PLUGINS){
    const d=doc(map.modelAsset),nodes=d.nodes.map((n:any)=>{const o=new THREE.Object3D();
      o.name=THREE.PropertyBinding.sanitizeNodeName(n.name??"");return o;});
    d.nodes.forEach((n:any,i:number)=>{for(const c of n.children??[])nodes[i]!.add(nodes[c]!);});
    const root=new THREE.Group();
    for(const n of d.scenes[d.scene??0].nodes)root.add(nodes[n]!);
    const index=new MapPackIndex(map.id,root,map.nodeGroups),summary=index.summary();
    assert.equal(summary.addresses,d.nodes.length+1);
    assert.ok(summary.groups.every(g=>g.count>0));
    assert.ok(!index.setOptionalGroupVisible(map.nodeGroups[0]!.id,false));
    assert.throws(()=>new MapPackIndex(map.id,root,[{id:"missing",label:"absent",pathPrefix:"zzzz-unknown",required:true}]),/missing required/);
    console.log("BUNDLE",map.id,"addresses",summary.addresses,"groups",summary.groups.map(g=>g.id+":"+g.count).join(","));
  }
});
test("shared template and all seven runtime role files contain expected assets",()=>{
  const template=doc(mintTemplate);
  assert.equal(template.skins[0].joints.length,26);assert.equal(template.animations.length,30);
  assert.equal(rolePlugins.length,7);pluginRegistry.validateDependencies();
  for(const role of rolePlugins){
    const diffuse=readResource(role.diffuse);assert.equal(diffuse.subarray(0,3).toString("hex"),"ffd8ff");
    const hd=readResource(role.diffuseHD);assert.equal(hd.subarray(0,3).toString("hex"),"ffd8ff");
    assert.equal(role.diffuseHD.required,false);assert.ok(hd.length<role.diffuseHD.maxTransferBytes);
    const dimensions=(jpeg:Buffer)=>{let off=2;while(off+9<jpeg.length&&jpeg[off]===255){const marker=jpeg[off+1],n=jpeg.readUInt16BE(off+2);if(marker===192||marker===194)return [jpeg.readUInt16BE(off+7),jpeg.readUInt16BE(off+5)];off+=2+n;}throw Error("JPEG size marker absent");};
    assert.deepEqual(dimensions(diffuse),[512,512]);assert.deepEqual(dimensions(hd),[1024,1024]);
    assert.ok(diffuse.length<=role.diffuse.maxTransferBytes);
    if(role.accessory){
      const prop=doc(role.accessory);
      for(const i of prop.scenes[0].nodes)assert.ok(["Head","Chest"].includes(prop.nodes[i].extras.attached_to));
      assert.ok(!prop.images?.length);
    }
  }
});
test("real standalone accessory GLB can be mounted and unloaded as an independent data model object",async()=>{
  clearAssetCache();const role=rolePlugins.find(r=>r.id==="hana")!;
  const actual=role.accessory!;
  const bytes=readResource(actual);
  globalThis.fetch=async()=>new Response(bytes as BodyInit);
  const session=new AssetSession(1);
  const scene=new THREE.Scene(),targets:THREE.Object3D[]=[];
  const box=new THREE.BoxGeometry(),cylinder=new THREE.CylinderGeometry();
  const mounted=await mountSceneObject({kind:"model",id:"fixture",asset:actual,floor:0,x:1,y:2,z:3,hotspot:"tasks"},
    {scene,floorHeight:3.8,targets,art:()=>{throw Error("not used")},assets:session,box,cylinder});
  assert.equal(scene.children.length,1);assert.deepEqual(mounted.root.position.toArray(),[1,2,3]);assert.ok(targets.length>=1);
  assert.equal(assetCacheStats().leases,1);mounted.unmount();mounted.unmount();assert.equal(scene.children.length,0);
  assert.equal(targets.length,0);assert.equal(assetCacheStats().leases,0);session.close();box.dispose();cylinder.dispose();
});
test("new tech map's original collider geometry has conservative connected standing anchors",()=>{
  const map=MAP_PLUGINS.find(m=>m.id==="lumen-station")!,r=.36,step=.24;
  const free=(x:number,z:number)=>Math.hypot(x,z)<=map.walkArea!.radius-r&&
    !map.colliders.some(c=>x>=c.x0-r&&x<=c.x1+r&&z>=c.z0-r&&z<=c.z1+r)&&
    !map.circles.some(c=>Math.hypot(x-c.x,z-c.z)<c.r+r);
  const q=(i:number,j:number)=>i+","+j;
  const grid=new Set<string>();
  for(let i=-50;i<=50;i++)for(let j=-50;j<=50;j++)if(free(i*step,j*step))grid.add(q(i,j));
  const a=map.spawn,first=q(Math.round(a.x/step),Math.round(a.z/step)),seen=new Set([first]),queue=[first];
  while(queue.length){const [i,j]=queue.shift()!.split(",").map(Number) as [number,number];
    for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]] as const){const k=q(i+di,j+dj);if(grid.has(k)&&!seen.has(k)){seen.add(k);queue.push(k);}}}
  const s=map.stations,all=[map.spawn,s.bossSeat,s.bossBoard,...s.desks,...s.meet,...s.sofa,...s.coffeeStools,s.coffeeBack,s.designSeat,...s.wander];
  assert.equal(all.length,34);
  for(const p of all){assert.ok(free(p.x,p.z),p.id);assert.ok([...seen].some(k=>{const [i,j]=k.split(",").map(Number) as [number,number];return Math.hypot(i*step-p.x,j*step-p.z)<.4}),p.id);}
  console.log("TECH",all.length,"safe anchors",seen.size,"connected grid nodes");
});

test("office map art profile matches original PBR names and never changes model topology or textures",()=>{
  const office=MAP_PLUGINS.find(m=>m.id==="y2-office")!;
  const profile=office.artDirection!;
  assert.ok(profile);assert.equal(validateMapArtDirection(profile),null);
  assert.ok(MAP_PLUGINS.filter(m=>m!==office&&m.id!=="y2-office-v2").every(m=>m.artDirection===undefined));
  const d=doc(office.modelAsset),root=new THREE.Group(),geometry=new THREE.BoxGeometry(),t=new THREE.Texture();
  const mats=d.materials.map((m:any)=>{
    const p=m.pbrMetallicRoughness??{};
    const material=new THREE.MeshStandardMaterial({
      name:m.name,color:new THREE.Color(...(p.baseColorFactor??[1,1,1]).slice(0,3) as [number,number,number]),
      map:p.baseColorTexture?t:null,normalMap:m.normalTexture?t:null,roughnessMap:p.metallicRoughnessTexture?t:null,roughness:p.roughnessFactor??1,metalness:p.metallicFactor??1,
      transparent:m.alphaMode==="BLEND",alphaTest:m.alphaMode==="MASK"?.5:0
    });
    root.add(new THREE.Mesh(geometry,material));return material;
  });
  const prior=mats.map((m:THREE.MeshStandardMaterial)=>({map:m.map,normalMap:m.normalMap,roughnessMap:m.roughnessMap,transparent:m.transparent,alphaTest:m.alphaTest,color:m.color.clone(),rough:m.roughness,metal:m.metalness}));
  const result=applyMapArtDirection(root,profile);
  assert.equal(result.id,"y2-light-oak-studio-v3");
  assert.equal(result.matched.length,profile.materials.length);
  assert.equal(root.children.length,d.materials.length);
  assert.equal(profile.materials.length,46);
  assert.equal(result.changed,53);
  const colorOf=(prefix:string):THREE.Color=>{
    const material=mats.find((m:THREE.MeshStandardMaterial)=>m.name.startsWith(prefix));
    assert.ok(material,prefix+" absent");
    return material.color;
  };
  for(const prefix of ["F04 /","F05 /","F09 /","Frame_Black","FU_Fabric_Charcoal","MR_Fabric_Grey","AR_Linen_Sage","OE_Folder_Green","Sign / Ground","lettering "]){
    const c=colorOf(prefix);
    assert.ok(c.b>c.g&&c.b>c.r,prefix+" office accent should read blue, not green");
  }
  for(const prefix of ["RL_Velvet_Green","RL_Rug","F14 /","F16 /","F17 /"]){
    const c=colorOf(prefix);
    assert.ok(c.r>c.g&&c.r>c.b,prefix+" office accent should read warm coral");
  }
  for(let i=0;i<mats.length;i++){
    const m=mats[i]!,old=prior[i]!;
    assert.equal(m.map,old.map);assert.equal(m.normalMap,old.normalMap);assert.equal(m.roughnessMap,old.roughnessMap);assert.equal(m.transparent,old.transparent);assert.equal(m.alphaTest,old.alphaTest);
    if(m.transparent||m.alphaTest>0||!profile.materials.some(r=>m.name.startsWith(r.prefix))){
      assert.ok(m.color.equals(old.color));assert.equal(m.roughness,old.rough);assert.equal(m.metalness,old.metal);}
  }
  const floor=mats.find((m:THREE.MeshStandardMaterial)=>m.name.startsWith("F02 /"))!;
  const desk=mats.find((m:THREE.MeshStandardMaterial)=>m.name==="Worktop_Oak")!;
  const originalUV=floor.map!.matrix.clone();
  const shader={fragmentShader:"#include <map_fragment>\n#include <roughnessmap_fragment>"};
  floor.onBeforeCompile(shader as never,{} as never);
  assert.match(shader.fragmentShader,/sqrt\(toneRGB\)/);
  assert.match(shader.fragmentShader,/diffuseColor.rgb=mix\(toneRGB,vec3\(1.\),0.0800\)/);
  assert.match(shader.fragmentShader,/roughnessFactor=mix\(roughnessFactor,1.,0.5000\)/);
  assert.ok(!shader.fragmentShader.includes("diffuseColor.a="));
  assert.ok(floor.map!.matrix.equals(originalUV));
  assert.ok(desk.color.equals(new THREE.Color(1,1,1)));
  assert.notEqual(floor.customProgramCacheKey(),desk.customProgramCacheKey());
  const grade=profile.materials.find(r=>r.prefix==="F02 /")!.mapTone!;
  // Typical walnut source texel measured from the model (sRGB 132/101/72).
  // Verify the actual linear grade brightens every channel but remains warm.
  const linear=new THREE.Color(0x846548);
  const luma=.2126*linear.r+.7152*linear.g+.0722*linear.b;
  const gradeChannel=(c:number)=>{
    const desat=c*(1-grade.desaturate)+luma*grade.desaturate;
    return ((1-grade.lift)*desat+grade.lift*Math.sqrt(desat))*(1-grade.wash)+grade.wash;
  };
  const bright=new THREE.Color(gradeChannel(linear.r),gradeChannel(linear.g),gradeChannel(linear.b));
  assert.ok(bright.r>linear.r*1.8&&bright.g>linear.g*2&&bright.b>linear.b*3);
  assert.ok(bright.r>bright.g&&bright.g>bright.b);
  assert.notEqual(validateMapArtDirection({id:"bad",materials:[{prefix:"x",mapTone:{lift:1,desaturate:.3,wash:.5}}]}),null);
  assert.equal(applyMapArtDirection(root,undefined).changed,0);
  const hud=mapHudPalette(profile);
  assert.equal(hud.button,"#405875");
  assert.equal(hud.active,"#e5b19e");
  assert.ok(MAP_PLUGINS.filter(m=>m!==office&&m.id!=="y2-office-v2").every(m=>mapHudPalette(m.artDirection)===DEFAULT_MAP_HUD_PALETTE));
  assert.equal(validateMapArtDirection({...profile,hudPalette:{...hud,button:"green"}}),"Invalid map HUD palette");
  // Contrast of icon, selected icon and informational text against their surfaces.
  const lum=(hex:string)=>{
    const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
    return .2126*r!+.7152*g!+.0722*b!;
  };
  const contrast=(a:string,b:string)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
  for(const [a,b] of [["#fff5df",hud.button],["#fff5df",hud.hover],[hud.activeInk,hud.active],[hud.ink,"#fffaf0"]])
    assert.ok(contrast(a!,b!)>=4.5,"office HUD contrast is too low");
  assert.notEqual(validateMapArtDirection({id:"bad",materials:[{prefix:"x",gain:[2,1,1]}]}),null);
  console.log("OFFICE STYLE",result.changed,"materials",result.matched.length,"rules; original textures and alpha preserved");
  geometry.dispose();t.dispose();for(const m of mats)m.dispose();
});

test("authored office stair clearance matches the original GLB 20 continuous treads and rail",()=>{
  const office=MAP_PLUGINS.find(m=>m.id==="y2-office")!,stair=office.stair!,d=doc(office.modelAsset);
  const group=d.nodes.find((n:any)=>n.name?.startsWith("04_STAIR / 20 continuous treads"));
  assert.ok(group);assert.equal(stair.treads,20);assert.ok(stair.railClearance!>=.55);
  const children=group.children.map((i:number)=>d.nodes[i]);
  const rail=children.find((n:any)=>n.name?.startsWith("custom F10 / champagne brass"));
  assert.ok(rail);
  const a=d.accessors[d.meshes[rail.mesh].primitives[0].attributes.POSITION];
  assert.ok(a.max[0]<stair.x0+stair.railClearance!-.48);
  const normal=[office.stations.bossSeat,...office.stations.desks,...office.stations.meet,...office.stations.sofa,...office.stations.coffeeStools,office.stations.designSeat];
  const ids=new Set(normal.filter(s=>s.action!=="stand").map(s=>s.id));
  const pickup=office.interactionStations!.find(s=>s.id==="coffee-machine-pickup")!;
  assert.ok(pickup&&pickup.action==="stand"&&pickup.coffeePickup===true);
  assert.ok(!normal.some(s=>s.coffeePickup)&&!ids.has(pickup.id));
  assert.ok(office.interactions!.every(s=>ids.has(s.stationId)||s.stationId===pickup.id&&s.kind==="coffee"&&!!s.meshHits?.length));
  assert.ok(office.interactions!.filter(s=>ids.has(s.stationId)).length>=16);
  assert.ok(office.interactions!.every(s=>!!s.meshHits?.length));
});

test("office lounge rest anchors contact the two real armchair cushions instead of floating",()=>{
  const office=MAP_PLUGINS.find(m=>m.id==="y2-office")!,blob=zlib.gunzipSync(readResource(office.modelAsset));
  const d=doc(office.modelAsset),binary=28+blob.readUInt32LE(12);
  const node=d.nodes.find((n:any)=>n.name==="Source / Lounge_Set_107");
  const prim=d.meshes[node.mesh].primitives.find((p:any)=>d.materials[p.material].name==="RL_Velvet_Green");
  function values(id:number,components:number){
    const a=d.accessors[id],v=d.bufferViews[a.bufferView],start=binary+(v.byteOffset??0)+(a.byteOffset??0);
    const stride=v.byteStride??(a.componentType===5123?2:4)*components,rows=[];
    for(let i=0;i<a.count;i++)for(let k=0;k<components;k++){const p=start+i*stride+k*(a.componentType===5123?2:4);rows.push(a.componentType===5126?blob.readFloatLE(p):a.componentType===5123?blob.readUInt16LE(p):blob.readUInt32LE(p));}
    return rows;
  }
  const geom=new THREE.BufferGeometry();geom.setAttribute("position",new THREE.Float32BufferAttribute(values(prim.attributes.POSITION,3),3));geom.setIndex(values(prim.indices,1));
  const mat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),mesh=new THREE.Mesh(geom,mat);
  mesh.position.fromArray(node.translation);mesh.quaternion.fromArray(node.rotation);mesh.scale.fromArray(node.scale);mesh.updateMatrixWorld(true);
  assert.equal(office.stations.sofa.length,2);
  for(const seat of office.stations.sofa){
    const x=seat.x+Math.sin(seat.yaw)*(seat.seatForward??.15),z=seat.z+Math.cos(seat.yaw)*(seat.seatForward??.15);
    const ray=new THREE.Raycaster(new THREE.Vector3(x,2,z),new THREE.Vector3(0,-1,0),0,2),h=ray.intersectObject(mesh,false)[0];
    assert.ok(h,seat.id+" must actually have a cushion beneath the animated pelvis");
    assert.equal(seat.restPose,"sit");assert.ok(Math.abs(h.point.y-.54)<.025);assert.ok(seat.seatApproach&&seat.tailLift);
    assert.ok((office.interactions!.find(a=>a.stationId===seat.id)!.markerHeight??0)>.91,"armchair marker must be above the actual .898m back");
    // The measured 5th percentile of the pelvis-weighted seated mesh
    // at the existing .78 actor scale is .200m (SitDown final frame).
    assert.ok(Math.abs((seat.seatLift??0)+.200-h.point.y)<.025);
    console.log("SEAT",seat.id,"physical surface",h.point.y.toFixed(3),"animated pelvis support",((seat.seatLift??0)+.200).toFixed(3));
  }
  for(const [x,z] of [[-5.85,2.05],[-5.85,3.35],[-4.05,4.15]] as const){
    const ray=new THREE.Raycaster(new THREE.Vector3(x,2,z),new THREE.Vector3(0,-1,0),0,2);
    assert.equal(ray.intersectObject(mesh,false).length,0,"old seat had no actual chair under it");
  }
  geom.dispose();mat.dispose();
});


test("authored east-stair seam closes actual 0.20m wall gap without occupying the stair lane",()=>{
  const office=MAP_PLUGINS.find(m=>m.id==="y2-office")!,blob=zlib.gunzipSync(readResource(office.modelAsset)),d=doc(office.modelAsset),bin=28+blob.readUInt32LE(12);
  const wall=d.nodes.find((n:any)=>n.name==="Envelope / 1").children.map((i:number)=>d.nodes[i]).find((n:any)=>n.name==="custom F01 / Travertine cream microcement");
  assert.ok(wall);const prim=d.meshes[wall.mesh].primitives[0];
  const values=(id:number,count:number)=>{const a=d.accessors[id],v=d.bufferViews[a.bufferView],width=a.componentType===5123?2:4,start=bin+(v.byteOffset??0)+(a.byteOffset??0),stride=v.byteStride??width*count,out=[];for(let i=0;i<a.count;i++)for(let k=0;k<count;k++){const p=start+i*stride+k*width;out.push(a.componentType===5126?blob.readFloatLE(p):width===2?blob.readUInt16LE(p):blob.readUInt32LE(p));}return out;};
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(values(prim.attributes.POSITION,3),3));g.setIndex(values(prim.indices,1));
  const mat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),existing=new THREE.Mesh(g,mat),def=office.cameraOcclusion!.seals![0]!,sealed=new THREE.Mesh(new THREE.BoxGeometry(def.width,def.height,def.depth),mat);
  sealed.position.set(def.x,def.y,def.z);sealed.updateMatrixWorld(true);
  assert.ok(def.x-def.width/2>office.stair!.x1,"must not narrow the actual stair");
  const ray=(y:number,z:number)=>new THREE.Raycaster(new THREE.Vector3(6.69,y,z),new THREE.Vector3(1,0,0),0,2);
  for(const z of [-3,.8,4.5]){
    assert.ok(ray(3.55,z).intersectObject(existing,false).length>0);
    assert.equal(ray(3.70,z).intersectObject(existing,false).length,0);
    assert.ok(ray(3.70,z).intersectObject(sealed,false).length>0);
    assert.equal(ray(3.20,z).intersectObject(sealed,false).length,0,"leave original wall and legitimate windows unmodified");
  }
  assert.equal(ray(3.70,-6).intersectObject(sealed,false).length,0);
  console.log("STAIR SEAM",def.id,"top gap closed y=",def.y-def.height/2,def.y+def.height/2,"east wall",def.x-def.width/2);
  g.dispose();sealed.geometry.dispose();mat.dispose();
});

test("office rounded furniture replaces exact GLB primitives without moving seats or task artwork",async()=>{
  const office=MAP_PLUGINS.find(m=>m.id==="y2-office")!;
  const profile=office.artDirection!.furniture!;
  const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
  const {applyFurniture}=await import("../client/src/engine/mapFurniture");
  const raw=zlib.gunzipSync(readResource(office.modelAsset)),jsonLength=raw.readUInt32LE(12);
  const json=JSON.parse(raw.subarray(20,20+jsonLength).toString());
  // Node fixture lacks browser image decoding. Strip only texture references
  // from materials; retain actual GLB geometry, node hierarchy and transforms.
  for(const m of json.materials){
    delete m.normalTexture;delete m.emissiveTexture;delete m.occlusionTexture;
    if(m.pbrMetallicRoughness){delete m.pbrMetallicRoughness.baseColorTexture;delete m.pbrMetallicRoughness.metallicRoughnessTexture;}
  }
  const encoded=Buffer.from(JSON.stringify(json)),pad=(4-encoded.length%4)%4;
  const tail=raw.subarray(20+jsonLength),head=Buffer.from(raw.subarray(0,20));
  head.writeUInt32LE(encoded.length+pad,12);head.writeUInt32LE(20+encoded.length+pad+tail.length,8);
  const binary=Buffer.concat([head,encoded,Buffer.alloc(pad,32),tail]);
  const gltf=await new GLTFLoader().parseAsync(binary.buffer.slice(binary.byteOffset,binary.byteOffset+binary.byteLength),"");
  gltf.scene.updateMatrixWorld(true);
  // Exercise actual source tread and front-riser triangles at all 20 levels.
  const {stairClickTarget}=await import("../client/src/engine/directionalNavigation");
  const stair=office.stair!,authored=stair.pickTreads!;
  const pack=new MapPackIndex(office.id,gltf.scene,office.nodeGroups);
  const srcTreads:THREE.Mesh[]=[];
  for(const g of pack.group(authored.group))g.traverse(o=>{
    if(o instanceof THREE.Mesh&&!Array.isArray(o.material)&&authored.materialPrefixes.some(p=>o.material.name.startsWith(p)))srcTreads.push(o);
  });
  assert.ok(srcTreads.length===2);
  const width=(stair.zBottom-stair.zTop)/stair.treads!,rise=office.floorHeight/stair.treads!;
  const fromHit=(hit:THREE.Intersection)=>{
    assert.ok(hit.face);
    return stairClickTarget(stair,office.floorHeight,hit.point,hit.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize(),true);
  };
  for(let i=0;i<20;i++){
    const z=stair.zBottom-(i+.5)*width,y=(i+1)*rise;
    const top=new THREE.Raycaster(new THREE.Vector3(stair.centerX,y+.09,z),new THREE.Vector3(0,-1,0)).intersectObjects(srcTreads,false)[0];
    assert.ok(top,"actual tread top "+i);
    const selected=fromHit(top);assert.ok(selected&&Math.abs(selected.y-y)<1e-5,"selected actual tread "+i);
    {
      const front=new THREE.Raycaster(new THREE.Vector3(stair.centerX,y-rise/2,stair.zBottom-i*width+.1),new THREE.Vector3(0,0,-1)).intersectObjects(srcTreads,false)[0];
      assert.ok(front,"actual front riser "+i);
      const selectedFront=fromHit(front);assert.ok(selectedFront&&Math.abs(selectedFront.y-y)<1e-5,"selected actual front riser "+i+" "+JSON.stringify(front.point));
    }
  }
  console.log("OFFICE CLICK 20 actual tread tops + 20 actual front risers selected correct height");
  const before=new Map<THREE.Mesh,{geo:THREE.BufferGeometry;matrix:THREE.Matrix4;bounds:THREE.Box3;name:string}>();
  gltf.scene.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.computeBoundingBox();before.set(o,{geo:o.geometry,matrix:o.matrixWorld.clone(),bounds:o.geometry.boundingBox!.clone(),name:o.name});}});
  const screen=[...before.keys()].find(m=>!Array.isArray(m.material)&&m.material.name==="Board / studio tasks")!;
  const lounge=[...before.keys()].filter(m=>!Array.isArray(m.material)&&m.material.name==="RL_Velvet_Green");
  assert.ok(screen);assert.ok(lounge.length>0);
  const rayHeight=(x:number,z:number)=>{
    const ray=new THREE.Raycaster(new THREE.Vector3(x,2,z),new THREE.Vector3(0,-1,0));
    return ray.intersectObjects(lounge,false)[0]?.point.y;
  };
  const seatHeights=[rayHeight(-4.86,1.88),rayHeight(-4.86,4.18)];
  const triangles=(g:THREE.BufferGeometry)=>(g.index?.count??g.attributes.position!.count)/3;
  const oldTriangles=[...before.keys()].reduce((n,m)=>n+triangles(m.geometry),0);
  const report=applyFurniture(gltf.scene,profile);
  assert.equal(report.replaced,44);assert.equal(report.tv,1);
  gltf.scene.updateMatrixWorld(true);
  let changed=0;
  for(const [m,old] of before){
    assert.ok(m.matrixWorld.equals(old.matrix)&&m.name===old.name);
    if(m.geometry!==old.geo){
      changed++;m.geometry.computeBoundingBox();
      assert.ok(m.geometry.boundingBox!.min.distanceTo(old.bounds.min)<.003);
      assert.ok(m.geometry.boundingBox!.max.distanceTo(old.bounds.max)<.003);
    }
  }
  assert.equal(changed,44);
  const newTriangles=[...before.keys()].reduce((n,m)=>n+triangles(m.geometry),0);
  assert.ok(newTriangles-oldTriangles<35000,"rounded office geometry exceeds mobile triangle budget");
  assert.deepEqual([rayHeight(-4.86,1.88),rayHeight(-4.86,4.18)],seatHeights);
  assert.ok(seatHeights.every(y=>y!==undefined&&Math.abs(y-.553)<.01),JSON.stringify(seatHeights));
  assert.equal(screen.geometry,before.get(screen)!.geo);
  for(const seat of lounge)assert.equal(seat.geometry,before.get(seat)!.geo);
  assert.ok(gltf.scene.getObjectByName("TaskTV_RoundedHousing"));
  assert.ok(gltf.scene.getObjectByName("TaskTV_StatusLight"));
  console.log("OFFICE FURNITURE",report.replaced,"exact source primitives; preserved lounge seats and task artwork; TV housings",report.tv,"triangle delta",newTriangles-oldTriangles,"unchanged lounge seat heights",seatHeights);
});

test("actual pre-parsed independent required GLB mounts unchanged with transferred lease and no second parse",async()=>{
 clearAssetCache();const actual=rolePlugins.find(r=>r.id==="hana")!.accessory!;
 const bytes=readResource(actual);let fetches=0,parses=0,dispose=0;
 globalThis.fetch=async()=>{fetches++;return new Response(bytes as BodyInit);};
 const src=new AssetSession(1),dst=new AssetSession(1),holder=new PreparedAssets<Awaited<ReturnType<GLTFLoader["parseAsync"]>>>();
 const scene=new THREE.Scene(),targets:THREE.Object3D[]=[],box=new THREE.BoxGeometry(),cylinder=new THREE.CylinderGeometry();
 try{
  const lease=await src.acquire(actual,b=>{parses++;return new GLTFLoader().parseAsync(b,"");});
  const root=lease.value.scene;holder.add("fixture",lease,g=>{dispose++;disposeObjectTrees([g.scene]);});
  const mounted=await mountSceneObject({kind:"model",id:"fixture",asset:actual,floor:0,x:0,y:0,z:0,hotspot:"tasks"},
    {scene,floorHeight:3.8,targets,art:()=>{throw Error("not used")},assets:dst,box,cylinder,takePreparedModel:id=>holder.take(id,dst)});
  assert.equal(mounted.root,root);assert.equal(fetches,1);assert.equal(parses,1);assert.equal(holder.pending,0);
  holder.close();src.close();assert.equal(dispose,0);assert.equal(assetCacheStats().leases,1);assert.ok(targets.length>0);
  mounted.unmount();mounted.unmount();assert.equal(scene.children.length,0);assert.equal(targets.length,0);assert.equal(assetCacheStats().leases,0);
 }finally{holder.close();src.close();dst.close();box.dispose();cylinder.dispose();clearAssetCache();}
});

test("island ecology batch declaration addresses actual decorative subtree, excludes rest/landmarks and leaves geometry manifest intact",()=>{
 const island=MAP_PLUGINS.find(m=>m.id==="qingyu-island")!;
 assert.deepEqual(island.staticBatchGroupIds,["grove"]);assert.equal(island.staticBatchCellMeters,8);
 const group=island.nodeGroups.find(g=>g.id==="grove");assert.ok(group?.required);
 const d=doc(island.modelAsset),root=d.nodes.findIndex((n:any)=>String(n.name).startsWith(group!.pathPrefix));
 assert.ok(root>=0);const ids:number[]=[];
 function visit(i:number){ids.push(i);for(const c of d.nodes[i].children??[])visit(c);}
 visit(root);
 assert.equal(ids.length,204);
 assert.ok(ids.every(i=>!(/lounger|hammock|cottage|pier|lighthouse|arrival|sand games/i.test(d.nodes[i].name??""))));
 const counts=new Map<string,number>();
 for(const i of ids){const mi=d.nodes[i].mesh;if(mi===undefined)continue;for(const [k,p] of d.meshes[mi].primitives.entries()){
  if((d.materials[p.material??0].alphaMode??"OPAQUE")!=="OPAQUE")continue;
  const key=mi+":"+k;counts.set(key,(counts.get(key)??0)+1);
 }}
 assert.equal([...counts.values()].reduce((n,v)=>n+v,0),193);
 console.log("ISLAND ECOLOGY",ids.length,"nodes, 193 opaque primitive references, theoretical repeated submissions",[...counts.values()].reduce((n,v)=>n+v-1,0));
 assert.equal([...counts.values()].reduce((n,v)=>n+v-1,0),148);
 assert.ok(MAP_PLUGINS.find(m=>m.id==="lumen-station")!.staticBatchGroupIds===undefined);
 assert.ok(MAP_PLUGINS.find(m=>m.id==="y2-office")!.staticBatchCellMeters===undefined);
});
