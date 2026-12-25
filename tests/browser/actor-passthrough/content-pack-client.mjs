import * as THREE from "three";
import sample from "__PRODUCT__/examples/content-packs/hana-emblem.pack.json";
import assetUrl from "__PRODUCT__/client/src/assets/role-hana-acc.glb.gz";
import {pluginRegistry} from "__PRODUCT__/client/src/plugins/index.ts";
import {registerContentPacksJson} from "__PRODUCT__/client/src/plugins/contentManifest.ts";
import {AssetSession,assetCacheStats} from "__PRODUCT__/client/src/plugins/assetRuntime.ts";
import {mountSceneObject} from "__PRODUCT__/client/src/plugins/sceneObjectsRuntime.ts";
const policy={pageHref:location.href,baseHref:document.baseURI,assetUrls:new Map([["hana-accessory",assetUrl]])};
let pack,scene,renderer,camera,session,box,cylinder,mounted,targets=[],beforeCount=0,meshCount=0;
async function mount(){
 beforeCount=pluginRegistry.list().length;[pack]=registerContentPacksJson(JSON.stringify(sample),pluginRegistry,policy);
 session=new AssetSession(1);scene=new THREE.Scene();scene.background=new THREE.Color(0xf6f0e7);box=new THREE.BoxGeometry();cylinder=new THREE.CylinderGeometry();
 scene.add(new THREE.HemisphereLight(0xfff5dc,0x797caa,2.5));const light=new THREE.DirectionalLight(0xffffff,2.4);light.position.set(3,5,4);scene.add(light);
 renderer=new THREE.WebGLRenderer({antialias:true});renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,2));document.body.appendChild(renderer.domElement);
 mounted=await mountSceneObject(pack.model,{scene,floorHeight:3.8,targets,art:()=>{throw Error("procedural art not used")},assets:session,box,cylinder});
 scene.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(mounted.root),center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3()),radius=Math.max(size.x,size.y,size.z,.001);
 camera=new THREE.PerspectiveCamera(40,innerWidth/innerHeight,.01,100);camera.position.copy(center).add(new THREE.Vector3(1,.65,2.2).multiplyScalar(radius/Math.min(1,innerWidth/innerHeight)));camera.lookAt(center);camera.updateMatrixWorld(true);
 let hit=null;const ray=new THREE.Raycaster();mounted.root.traverse(o=>{if(o.isMesh)meshCount++;});
 for(const o of targets){const local=new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).project(camera);ray.setFromCamera(new THREE.Vector2(local.x,local.y),camera);const h=ray.intersectObjects(targets,false)[0];if(h){hit=h.object.userData.ownerId;break;}}
 renderer.render(scene,camera);
 const gl=renderer.getContext();
 return {id:pack.plugin.id,version:pack.plugin.version,schema:pack.plugin.contentContract.schemaVersion,sha256:pack.model.asset.sha256,url:pack.model.asset.url,registered:pluginRegistry.list().length,beforeCount,meshCount,targets:targets.length,hit,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,leases:assetCacheStats().leases,buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],bounds:size.toArray()};
}
async function negatives(){
 const initial=pluginRegistry.list().length,results=[];
 const cases=[["schema",q=>q.schemaVersion=999],["engine",q=>q.engine={min:2,max:3}],["dependency",q=>{q.dependencies[0].minVersion=2;q.dependencies[0].maxVersion=3}],["external",q=>{delete q.assets[0].assetKey;q.assets[0].url="https://invalid.example/forbidden.glb"}],["code",q=>q.script="not executable"]];
 for(const [label,mutate] of cases){const q=JSON.parse(JSON.stringify(sample));q.id="example/bad-"+label;q.assets[0].id=q.id+"/model";q.model.asset=q.assets[0].id;mutate(q);try{registerContentPacksJson(JSON.stringify(q),pluginRegistry,policy);results.push({label,rejected:false})}catch(e){results.push({label,rejected:true,error:String(e)})}}
 let parserCalls=0,hashError="";const bad=new AssetSession(1);
 try{await bad.acquire({...pack.model.asset,sha256:"0".repeat(64)},async()=>{parserCalls++;return 1},{attempts:1});}catch(e){hashError=String(e);}finally{bad.close();}
 return {results,initial,after:pluginRegistry.list().length,parserCalls,hashError,leases:assetCacheStats().leases};
}
function unmount(){
 mounted.unmount();mounted.unmount();pluginRegistry.unregister(pack.plugin.id);session.close();renderer.render(scene,camera);
 const s={targets:targets.length,registered:pluginRegistry.list().length,beforeCount,leases:assetCacheStats().leases,drawCalls:renderer.info.render.calls,modelPresent:scene.children.some(o=>o.name==="plugin:"+pack.model.id)};
 box.dispose();cylinder.dispose();renderer.dispose();renderer.domElement.remove();return s;
}
window.__y2ContentProbe={mount,negatives,unmount};
