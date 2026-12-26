import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync,writeFileSync,symlinkSync,rmSync } from "node:fs";
import { join,resolve } from "node:path";
import { tmpdir } from "node:os";
import { deflateSync,gzipSync } from "node:zlib";
import { inspectImage,checkBasisChannel,auditGlb,auditDirectory,validatePlan } from "../scripts/texture-pipeline-audit.mjs";
// Synthetic *container headers*, deliberately not real Basis bitstreams.
// These explain structural parser behavior and must never be used for visual
// or actual transcoder acceptance. PNG pixel fixtures are local test-only.
const KTX=Buffer.from([171,75,84,88,32,50,48,187,13,10,26,10]);
function ktxFixture({width=4,height=4,levels=3,color=false,codec="UASTC",channels=codec==="ETC1S"?[0]:[0],scheme=codec==="ETC1S"?1:0}={}){
 const dfd=80+24*levels,ds=28+16*channels.length,sgdSize=codec==="ETC1S"?32:0,sgd=sgdSize?Math.ceil((dfd+ds)/8)*8:0,data=Math.ceil(Math.max(dfd+ds,sgd+sgdSize)/16)*16;
 const sizes=Array.from({length:levels},(_,i)=>Math.max(16,Math.ceil(Math.max(1,width>>i)/4)*Math.ceil(Math.max(1,height>>i)/4)*16));
 const buf=Buffer.alloc(data+sizes.reduce((a,b)=>a+b,0));KTX.copy(buf);buf.writeUInt32LE(1,16);buf.writeUInt32LE(width,20);buf.writeUInt32LE(height,24);buf.writeUInt32LE(1,36);buf.writeUInt32LE(levels,40);buf.writeUInt32LE(scheme,44);buf.writeUInt32LE(dfd,48);buf.writeUInt32LE(ds,52);buf.writeBigUInt64LE(BigInt(sgd),64);buf.writeBigUInt64LE(BigInt(sgdSize),72);
 buf.writeUInt32LE(ds,dfd);buf.writeUInt16LE(2,dfd+8);buf.writeUInt16LE(ds-4,dfd+10);buf[dfd+12]=codec==="ETC1S"?163:166;buf[dfd+13]=color?1:0;buf[dfd+14]=color?2:1;buf[dfd+16]=3;buf[dfd+17]=3;buf[dfd+20]=16;
 channels.forEach((ch,i)=>{buf[dfd+28+i*16+2]=127;buf[dfd+28+i*16+3]=ch;});
 let offset=data;
 for(let i=levels-1;i>=0;i--){const o=80+i*24;buf.writeBigUInt64LE(BigInt(offset),o);buf.writeBigUInt64LE(BigInt(sizes[i]),o+8);buf.writeBigUInt64LE(BigInt(codec==="ETC1S"?0:sizes[i]),o+16);offset+=sizes[i];}
 return buf;
}
function crc32(bytes){let c=0xffffffff;for(const byte of bytes){c^=byte;for(let i=0;i<8;i++)c=c&1?(c>>>1)^0xedb88320:c>>>1;}return(c^0xffffffff)>>>0;}
function png(width=4,height=4,alpha=false,value=128){
 const chunk=(name,raw)=>{const type=Buffer.from(name),head=Buffer.alloc(4),crc=Buffer.alloc(4);head.writeUInt32BE(raw.length);crc.writeUInt32BE(crc32(Buffer.concat([type,raw])));return Buffer.concat([head,type,raw,crc]);};
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=alpha?6:2;
 const stride=1+width*(alpha?4:3),rows=Buffer.alloc(stride*height,value);for(let y=0;y<height;y++)rows[y*stride]=0;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",ihdr),chunk("IDAT",deflateSync(rows)),chunk("IEND",Buffer.alloc(0))]);
}
const inspect=bytes=>inspectImage(bytes,"image/ktx2");
const mutate=(bytes,f)=>{const changed=Buffer.from(bytes);f(changed);return changed;};
function glbFixture({fallback=true,basis=true,basisIndex=1,sourceUri=false,coreMime="image/png",required=!fallback}={}){
 const image0=png(),image1=ktxFixture({color:true}),padded=b=>Buffer.concat([b,Buffer.alloc((4-b.length%4)%4)]);
 const a=padded(image0),b=padded(image1),bin=Buffer.concat([a,b]);
 const doc={asset:{version:"2.0"},buffers:[{byteLength:bin.length}],bufferViews:[{buffer:0,byteLength:image0.length,byteOffset:0},{buffer:0,byteLength:image1.length,byteOffset:a.length}],
  images:[{bufferView:0,mimeType:coreMime,...(sourceUri?{uri:"https://example.invalid/i.png"}:{})},{bufferView:1,mimeType:"image/ktx2"}],
  textures:[{...(fallback?{source:0}:{}),...(basis?{extensions:{KHR_texture_basisu:{source:basisIndex}}}:{})}],extensionsUsed:basis?["KHR_texture_basisu"]:[],extensionsRequired:basis&&required?["KHR_texture_basisu"]:[],
  materials:[{name:"fixture-color",pbrMetallicRoughness:{baseColorTexture:{index:0}}}]};
 const jsonRaw=Buffer.from(JSON.stringify(doc)),json=padded(jsonRaw);json.fill(32,jsonRaw.length);
 const h=Buffer.alloc(20),bh=Buffer.alloc(8);h.write("glTF");h.writeUInt32LE(2,4);h.writeUInt32LE(20+json.length+8+bin.length,8);h.writeUInt32LE(json.length,12);h.writeUInt32LE(0x4e4f534a,16);bh.writeUInt32LE(bin.length);bh.writeUInt32LE(0x004e4942,4);
 return Buffer.concat([h,json,bh,bin]);
}

test("real project delivered GLBs and standalone images are inspected without rewriting any assets",()=>{
 const root=resolve(import.meta.dirname,"../client/src/assets"),r=auditDirectory(root);
 assert.equal(r.mode,"offline-inventory-only");
 for(const name of ["y2-office.glb.gz","qingyu-island.glb.gz","mint-template.glb.gz","lumen-station.glb.gz"]){const m=r.models.find(v=>v.file===name);assert.ok(m&&m.imagesCount>0&&m.rgbaMipEstimate>m.embeddedImageBytes);assert.ok(m.images.every(i=>i.width>0&&i.height>0));}
 assert.ok(r.images.some(i=>i.file==="tex-walnut.webp"&&i.format==="webp"));
 for(const m of r.models.filter(m=>m.sourceComparison.status==="different")){assert.notEqual(m.sha256,m.sourceComparison.sourceSha256);assert.ok(m.warnings.some(w=>w.includes("gzip differ")));}
});
test("minimal synthetic UASTC/ETC1S headers enforce channel, mip and budget profile",()=>{
 const u=inspect(ktxFixture());assert.equal(u.codec,"UASTC");assert.equal(u.levels,3);assert.equal(u.rgb,true);assert.equal(u.rgbaMipEstimate,84);assert.equal(u.block4x4MipEstimate,48);assert.ok(checkBasisChannel(u,"normal"));assert.ok(checkBasisChannel(u,"orm"));
 const e=inspect(ktxFixture({color:true,codec:"ETC1S"}));assert.equal(e.codec,"ETC1S");assert.equal(e.transfer,2);assert.ok(checkBasisChannel(e,"baseColor"));
 assert.throws(()=>checkBasisChannel(e,"normal"),/color-space/);
 assert.throws(()=>checkBasisChannel(inspect(ktxFixture({codec:"ETC1S"})),"normal"),/requires UASTC/);
 assert.throws(()=>checkBasisChannel(inspect(ktxFixture({channels:[6]})),"normal"),/full RGB/);
 assert.throws(()=>checkBasisChannel(inspect(ktxFixture({levels:1})),"normal"),/complete mip/);
 assert.throws(()=>checkBasisChannel(inspect(ktxFixture({width:12,height:4,levels:4})),"normal"),/power of two/);
});
test("KTX2 magic, truncated ranges, u64 overflow, overlapping ranges, DFD/scheme, invalid channels are rejected",()=>{
 const a=ktxFixture();
 for(const [fn,pattern] of [
  [b=>b[0]=0,/identifier/],[b=>b.writeUInt32LE(0,40),/mip level/],
  [b=>b.writeBigUInt64LE(2n**63n,80),/Unsafe/],[b=>b.writeBigUInt64LE(80n,80),/outside file/],
  [b=>b.writeBigUInt64LE(b.readBigUInt64LE(104),80),/Overlapping/],[b=>b.writeUInt32LE(1,44),/codec/],
  [b=>b[b.readUInt32LE(48)+15]=1,/Premultiplied/],[b=>b[b.readUInt32LE(48)+31]=15,/sample channels/],
  [b=>b.writeUInt32LE(1,56),/metadata/],[b=>b.writeUInt32LE(2,36),/portable 2D/],
 ])assert.throws(()=>inspect(mutate(a,fn)),pattern);
 assert.throws(()=>inspect(a.subarray(0,90)),/header/);
});
test("GLB KTX source index, fallback, MIME and external dependency policy are checked",()=>{
 const r=auditGlb(glbFixture());assert.equal(r.imagesCount,2);assert.equal(r.slots.baseColor,1);assert.equal(r.images[0].uses[0].variant,"fallback");assert.equal(r.images[1].uses[0].variant,"ktx2");assert.deepEqual(r.warnings,[]);
 const noFallback=auditGlb(glbFixture({fallback:false}));assert.match(noFallback.warnings[0],/no PNG\/JPEG fallback/);
 assert.throws(()=>auditGlb(glbFixture({fallback:false,required:false})),/missing PNG\/JPEG fallback/);
 assert.throws(()=>auditGlb(glbFixture({basisIndex:10})),/source index/);assert.throws(()=>auditGlb(glbFixture({basisIndex:0})),/MIME mismatch/);
 assert.throws(()=>auditGlb(glbFixture({coreMime:"image/jpeg"})),/JPEG identifier/);assert.throws(()=>auditGlb(glbFixture({sourceUri:true})),/External dependencies/);
});
test("inventory reports source-vs-delivery drift with both hashes without mutating either",()=>{
 const dir=mkdtempSync(join(tmpdir(),"y2-ktx-audit-"));
 try{
  const a=glbFixture(),other=glbFixture({fallback:false});
  // filename-local fixture, not an actual compressed texture.
  writeFileSync(join(dir,"model.glb"),a);writeFileSync(join(dir,"model.glb.gz"),gzipSync(other));
  const m=auditDirectory(dir).models[0];assert.equal(m.sourceComparison.status,"different");assert.notEqual(m.sha256,m.sourceComparison.sourceSha256);assert.equal(m.sourceComparison.binPayloadIdentical,true);assert.ok(m.sourceComparison.changedJsonTopLevel.includes("textures"));assert.match(m.warnings.at(-1),/retain both pins/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test("manifest verifies actual local file/hash/dimension pins, rejects fake semantic reuse and missing fallback/alpha",()=>{
 const dir=mkdtempSync(join(tmpdir(),"y2-ktx-plan-"));
 try{
  const file=(name,buffer,mime)=>{writeFileSync(join(dir,name),buffer);const i=inspectImage(buffer,mime);return {file:name,sha256:i.sha256,bytes:i.bytes,width:i.width,height:i.height};};
  const normal=file("normal.png",png(),"image/png"),data=file("normal.ktx2",ktxFixture(),"image/ktx2"),color=file("color.ktx2",ktxFixture({color:true,codec:"ETC1S"}),"image/ktx2");
  const entry={id:"deck-normal",channel:"normal",provenance:"Synthetic test-only source",alpha:false,source:normal,fallback:normal,ktx2:data},doc={schemaVersion:1,entries:[entry]};
  const result=validatePlan(doc,dir);assert.equal(result.activationReady,false);assert.equal(result.rgbaMipEstimate,84);
  assert.throws(()=>validatePlan({schemaVersion:1,entries:[{...entry,source:{...normal,sha256:"0".repeat(64)}}]},dir),/pin mismatch/);
  assert.throws(()=>validatePlan({schemaVersion:1,entries:[{...entry,url:"https://example.invalid"}]},dir),/Unknown texture/);
  assert.throws(()=>validatePlan({schemaVersion:1,entries:[{...entry,fallback:undefined}]},dir),/Missing pinned/);
  assert.throws(()=>validatePlan({schemaVersion:1,entries:[{...entry,alpha:true}]},dir),/Alpha texture/);
  assert.throws(()=>validatePlan({schemaVersion:1,entries:[entry,{...entry,id:"deck-color",channel:"baseColor",ktx2:color}]},dir),/incompatible semantic/);
  const wrong=file("large.png",png(8,4),"image/png");assert.throws(()=>validatePlan({schemaVersion:1,entries:[{...entry,fallback:wrong}]},dir),/dimensions mismatch/);
  assert.throws(()=>validatePlan({schemaVersion:1,entries:[{...entry,source:{...normal,file:"../normal.png"}}]},dir),/nonlocal/);
  symlinkSync(join(dir,"normal.png"),join(dir,"link.png"));assert.throws(()=>validatePlan({schemaVersion:1,entries:[{...entry,source:{...normal,file:"link.png"}}]},dir),/regular file/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
