import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { StaticMapBatches, STATIC_PICK_LAYER, staticBatchEnabled } from "../client/src/engine/staticMapBatches";
test("static identical instances preserve source geometry, world matrices, picking and per-room floor visibility",()=>{
 const s=new THREE.Scene(),floor=new THREE.Group(),second=new THREE.Group(),g=new THREE.BoxGeometry(),m=new THREE.MeshStandardMaterial();
 s.add(floor,second);const a=new THREE.Mesh(g,m),b=new THREE.Mesh(g,m),outside=new THREE.Mesh(g,m);a.position.set(2,1,0);b.position.set(-2,1,0);floor.position.z=3;floor.add(a,b);second.add(outside);
 const glass=new THREE.Mesh(g,new THREE.MeshStandardMaterial({transparent:true}));floor.add(glass);
 const mirrored=new THREE.Mesh(g,m);mirrored.scale.x=-1;floor.add(mirrored);
 const excluded=new THREE.Mesh(g,m);floor.add(excluded);
 s.updateMatrixWorld(true);const snapshots=[a,b].map(o=>o.matrixWorld.clone().elements);
 const batches=new StaticMapBatches(s,[floor,second],new Set([excluded]));
 assert.deepEqual(batches.report,{batches:1,sources:2,savedSubmissions:1});
 const batch=batches.root.children[0] as THREE.InstancedMesh;
 assert.equal(batch.geometry,g);assert.equal(batch.material,m);assert.equal(batch.count,2);
 const mat=new THREE.Matrix4();for(let i=0;i<2;i++){batch.getMatrixAt(i,mat);assert.deepEqual(mat.elements,snapshots[i]);}
 assert.deepEqual(batch.userData.staticSourceIds,[a.uuid,b.uuid]);
 assert.equal(a.layers.mask,1<<STATIC_PICK_LAYER);assert.equal(a.visible,true);
 assert.equal(glass.layers.mask,1);assert.equal(mirrored.layers.mask,1);assert.equal(outside.layers.mask,1);assert.equal(excluded.layers.mask,1);
 const ray=new THREE.Raycaster(new THREE.Vector3(2,4,3),new THREE.Vector3(0,-1,0));
 assert.equal(ray.intersectObject(a).length,0);ray.layers.enable(STATIC_PICK_LAYER);assert.ok(ray.intersectObject(a).length>0);
 floor.visible=false;batches.syncVisibility();assert.equal(batch.count,0);assert.equal(batch.visible,false);
 floor.visible=true;a.visible=false;batches.syncVisibility();assert.equal(batch.count,1);assert.deepEqual(batch.userData.staticVisibleSourceIds,[b.uuid]);
 a.visible=true;batches.syncVisibility();assert.equal(batch.count,2);
 const cam=new THREE.OrthographicCamera(-.8,.8,.8,-.8,.1,20);cam.position.set(2,1,8);cam.lookAt(2,1,3);cam.updateMatrixWorld(true);
 batches.prepareFrame(cam,true);assert.equal(batch.count,1);assert.deepEqual(batch.userData.staticVisibleSourceIds,[a.uuid]);
 assert.equal(batch.userData.staticFrustumCulling,true);const version=batch.instanceMatrix.version;
 batches.prepareFrame(cam,true);assert.equal(batch.instanceMatrix.version,version);
 // Shadow-enabled path retains offscreen casters and exact transforms.
 batches.prepareFrame(cam,false);assert.equal(batch.count,2);assert.equal(batch.userData.staticFrustumCulling,false);

 let released=0;batch.addEventListener("dispose",()=>released++);let geometryReleased=0;g.addEventListener("dispose",()=>geometryReleased++);
 batches.dispose();batches.dispose();assert.equal(released,1);assert.equal(geometryReleased,0);assert.equal(a.layers.mask,1);assert.equal(b.layers.mask,1);assert.equal(batches.root.parent,null);
 assert.equal(staticBatchEnabled("?y2StaticBatch=0"),false);assert.equal(staticBatchEnabled(""),true);
});
