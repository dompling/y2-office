import {test} from "node:test";
import assert from "node:assert/strict";
import {Box3,Vector3} from "three";
import stand from "./stand.cjs";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop,sample}=await import("../../client/src/world/editor/room.ts");
const {catalog,furnish,shelf}=await import("../../client/src/world/furniture/catalog.ts");
const {importStatic,MAX_GLB}=await import("../../client/src/world/furniture/import.ts");
const {createPiece}=await import("../../client/src/world/furniture/model.ts");
const {restorePlot}=await import("../../client/src/world/editor/archive.ts");
const {prepareBuilding}=await import("../../client/src/world/editor/storeys.ts");
const {buildScene}=await import("../../client/src/world/editor/view.ts");
hooks.deregister();
const glb=(modify)=>Uint8Array.from(stand(modify)).buffer;
const plant=catalog.find(e=>e.asset.id==="pottedplant").asset;
function home(){
  const s=workshop(),edit=cmd=>s.edit(s.read(),cmd);
  edit(sample());
  const place=(a,p,y=0,id)=>{const b=s.read().blueprint;return edit(furnish(b,b.levels[0],a,p,y,id));};
  return {s,edit,place};
}
test("every CC0 model and generated shelf fits its declared bounds",()=>{
  assert.equal(catalog.length,12);
  for(const a of [...catalog.map(c=>c.asset),shelf(800,1800,350,5,24),importStatic(glb(),"local-stand")]){
    const m=createPiece(a),box=new Box3().setFromObject(m.group);
    const size=box.getSize(new Vector3()).toArray().map(n=>Math.round(n*1000));
    assert.deepEqual(size,a.size,a.id);assert.ok(Math.abs(box.min.y)<1e-5);
    m.dispose();
  }
});
test("import respects the byte view and rejects references, extensions, bad counts, indices, and transforms",()=>{
  const a=importStatic(glb(),"local-stand");
  assert.deepEqual(a.size,[400,550,400]);assert.equal(a.mesh.length,64);
  for(const edit of [d=>d.buffers[0].uri="other.bin",d=>d.extensionsUsed=["bad"],d=>d.nodes[0].translation=[0,1,0],
    d=>d.accessors[0].count=10000000,d=>d.bufferViews[1].byteOffset=1000,d=>d.images=[],
    (_,b)=>b.writeFloatLE(NaN,0),(_,b)=>b.writeUInt8(99,48),d=>d.meshes[0].primitives[0].mode=1])
    assert.throws(()=>importStatic(glb(edit),"bad"));
  assert.throws(()=>importStatic(new ArrayBuffer(MAX_GLB+1),"bad"));
  assert.throws(()=>importStatic(glb().slice(0,-2),"bad"));
});
test("shelf dimensions, chair occupancy and the door are protected atomically",()=>{
  const {s,place}=home(),base=s.read();
  assert.throws(()=>place(shelf(800,500,300,8,35),[2000,2500]),/净空/);
  assert.throws(()=>place(plant,[4000,2500]),/重叠/);
  assert.throws(()=>place(plant,[4000,5000]),/墙体/);
  assert.deepEqual(s.read(),base);
});
test("move rotated shelf, save and restore catalog, custom and local mesh without adding false seats",()=>{
  const {s,place,edit}=home();
  const a=shelf(900,1800,350,4,24);
  const id=place(a,[2000,2000]).blueprint.levels[0].items.at(-1).id;
  place(a,[2000,3000],90,id);place(plant,[5500,1500],0,"");place(importStatic(glb(),"local-stand"),[5500,3500]);
  const plan=restorePlot(s.read().blueprint);
  edit("undo");edit([{type:"restore",level:"L0",blueprint:plan}]);
  const b=prepareBuilding(plan,s.prepare().preview);
  assert.equal(b.parcel.furniture.length,4);assert.equal(b.parcel.slots.length,1);
  assert.equal(b.navigation.free(0,2,3.3),false);assert.equal(b.navigation.free(0,2,2),true);
  const model=buildScene(b,b.outlines[0]);model.dispose();
});
