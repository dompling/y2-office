/** Offline Y2 texture inventory/preflight; deliberately NOT imported by the
 * app, asset loader, generator, or map plugins. No browser/decoder/network.
 * Reference: KTX 2.0 and Khronos KHR_texture_basisu, linked in docs/texture-pipeline.md.
 * Header/range checks are not a complete KTX conformance or transcode test. */
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { resolve, join, extname } from "node:path";
import { gunzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";

const MiB=1024*1024, TRANSFER_LIMIT=25*MiB, EXPANDED_LIMIT=64*MiB;
const KTX_MAGIC=Buffer.from([171,75,84,88,32,50,48,187,13,10,26,10]);
const PNG_MAGIC=Buffer.from([137,80,78,71,13,10,26,10]);
const CHANNELS=new Set(["baseColor","emissive","normal","orm","occlusion","metallicRoughness","data"]);
const COLOR=new Set(["baseColor","emissive"]);
const require_=(condition,reason)=>{if(!condition)throw Error(reason);};
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const validInteger=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const dimensions=(width,height)=>{require_(validInteger(width,1,8192)&&validInteger(height,1,8192),"Invalid or excessive image dimensions");return {width,height};};
const fitLevels=(w,h)=>Math.floor(Math.log2(Math.max(w,h)))+1;
const mipEstimate=(w,h,block=false)=>{
 let bytes=0;const count=fitLevels(w,h);
 for(let i=0;i<count;i++){bytes+=block?Math.ceil(w/4)*Math.ceil(h/4)*16:w*h*4;w=Math.max(1,Math.floor(w/2));h=Math.max(1,Math.floor(h/2));}
 return bytes;
};

function ktxHeader(bytes){
 require_(bytes.length>=104&&bytes.subarray(0,12).equals(KTX_MAGIC),"Invalid KTX2 identifier or header");
 const u32=o=>bytes.readUInt32LE(o),u64=o=>{const n=bytes.readBigUInt64LE(o);require_(n<=BigInt(Number.MAX_SAFE_INTEGER),"Unsafe KTX2 range");return Number(n);};
 const vkFormat=u32(12),typeSize=u32(16),width=u32(20),height=u32(24),depth=u32(28),layers=u32(32),faces=u32(36),levels=u32(40),scheme=u32(44);
 dimensions(width,height);
 require_(vkFormat===0&&typeSize===1&&depth===0&&layers===0&&faces===1&&width%4===0&&height%4===0,"Expected a portable 2D Basis Universal KTX2 texture");
 require_(validInteger(levels,1,fitLevels(width,height))&&80+24*levels<=bytes.length,"Invalid KTX2 mip level index");
 const headerEnd=80+24*levels,ranges=[];
 const range=(name,start,length,required=false)=>{
  if(length===0){require_(!required&&start===0,"Missing or inconsistent KTX2 "+name);return;}
  require_(validInteger(start,headerEnd,bytes.length)&&validInteger(length,1,bytes.length-start),"KTX2 "+name+" outside file");
  ranges.push({name,start,end:start+length});
 };
 const dfd=u32(48),dfdSize=u32(52),kvd=u32(56),kvdSize=u32(60),sgd=u64(64),sgdSize=u64(72);
 range("DFD",dfd,dfdSize,true);range("metadata",kvd,kvdSize);range("global data",sgd,sgdSize);
 require_(dfdSize>=28&&dfd%4===0&&u32(dfd)===dfdSize&&u32(dfd+4)===0,"Invalid KTX2 basic DFD");
 const version=bytes.readUInt16LE(dfd+8),blockSize=bytes.readUInt16LE(dfd+10),model=bytes[dfd+12],primaries=bytes[dfd+13],transfer=bytes[dfd+14],flags=bytes[dfd+15];
 require_(version===2&&blockSize>=24&&(blockSize-24)%16===0&&blockSize+4<=dfdSize,"Invalid KTX2 descriptor block");
 require_(bytes[dfd+16]===3&&bytes[dfd+17]===3&&bytes[dfd+18]===0&&bytes[dfd+19]===0,"Expected KTX2 4x4 encoding blocks");
 // Khronos DFD ETC1S=163, UASTC=166. This is the narrow project profile,
 // not all possible legal KTX2 formats.
 const codec=model===163?"ETC1S":model===166?"UASTC":null;
 require_(codec&&((codec==="ETC1S"&&scheme===1&&sgdSize>0)||(codec==="UASTC"&&(scheme===0||scheme===2)&&sgdSize===0)),"KTX2 codec/supercompression/SGD mismatch");
 require_((flags&1)===0,"Premultiplied alpha is outside the Y2 glTF texture profile");
 for(let i=0;i<levels;i++){
  const o=80+i*24,start=u64(o),size=u64(o+8),expanded=u64(o+16);
  range("mip "+i,start,size,true);
  const expectedBlockBytes=Math.ceil(Math.max(1,Math.floor(width/2**i))/4)*Math.ceil(Math.max(1,Math.floor(height/2**i))/4)*16;
  require_(codec==="ETC1S"?expanded===0:expanded===expectedBlockBytes&&expanded<=EXPANDED_LIMIT,"Invalid KTX2 mip expanded size");
  if(codec==="UASTC"&&scheme===0)require_(size===expectedBlockBytes&&start%16===0,"Invalid uncompressed UASTC block range/alignment");
 }
 ranges.sort((a,b)=>a.start-b.start);
 for(let i=1;i<ranges.length;i++)require_(ranges[i-1].end<=ranges[i].start,"Overlapping KTX2 data ranges");
 const metadata=new Map();
 if(kvdSize){
  require_(kvd%4===0,"Unaligned KTX2 metadata");
  for(let offset=kvd;offset<kvd+kvdSize;){
   require_(offset+4<=kvd+kvdSize,"Truncated KTX2 metadata length");
   const size=u32(offset);offset+=4;
   require_(validInteger(size,2,kvd+kvdSize-offset),"Invalid KTX2 metadata entry");
   const item=bytes.subarray(offset,offset+size),nul=item.indexOf(0);
   require_(nul>0,"Invalid KTX2 metadata key");
   const key=item.subarray(0,nul).toString("utf8"),value=item.subarray(nul+1).toString("utf8").replace(/\0+$/,"");
   require_(!metadata.has(key),"Duplicate KTX2 metadata key");metadata.set(key,value);
   offset+=Math.ceil(size/4)*4;require_(offset<=kvd+kvdSize,"Truncated KTX2 metadata padding");
  }
 }
 require_(!metadata.has("KTXorientation")||metadata.get("KTXorientation")==="rd","Unsupported KTX2 orientation");
 require_(!metadata.has("KTXswizzle")||metadata.get("KTXswizzle")==="rgba","Unsupported KTX2 swizzle");
 const sampleTypes=[];
 for(let i=dfd+28;i+16<=dfd+4+blockSize;i+=16)sampleTypes.push(bytes[i+3]&15);
 const profile=sampleTypes.slice().sort((a,b)=>a-b).join(",");
 require_(codec==="ETC1S"?["0","0,15","3","3,4"].includes(profile):["0","3","4","6"].includes(profile),"Unsupported Basis DFD sample channels");
 const rgb=codec==="ETC1S"?sampleTypes.includes(0):sampleTypes.includes(0)||sampleTypes.includes(3);
 const alpha=codec==="ETC1S"?sampleTypes.includes(15):sampleTypes.includes(3);
 return {format:"ktx2",width,height,levels,fullMipChain:levels===fitLevels(width,height),codec,scheme,primaries,transfer,dfdSampleTypes:sampleTypes,rgb,alpha};
}

function jpegHeader(bytes){
 require_(bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255,"Invalid JPEG identifier");
 for(let offset=2;offset<bytes.length;){
  require_(bytes[offset]===255,"Invalid JPEG marker");while(bytes[offset]===255)offset++;
  const marker=bytes[offset++];
  if(marker===0xd9||marker===0xda)break;
  if(marker===1||(marker>=0xd0&&marker<=0xd7))continue;
  require_(offset+2<=bytes.length,"Truncated JPEG marker");const size=bytes.readUInt16BE(offset);
  require_(size>=2&&size<=bytes.length-offset,"Invalid JPEG marker length");
  if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
   require_(size>=8,"Truncated JPEG frame");return {format:"jpeg",...dimensions(bytes.readUInt16BE(offset+5),bytes.readUInt16BE(offset+3)),alpha:false};
  }
  offset+=size;
 }
 throw Error("JPEG dimensions not found");
}
function pngHeader(bytes){
 require_(bytes.length>=33&&bytes.subarray(0,8).equals(PNG_MAGIC)&&bytes.readUInt32BE(8)===13&&bytes.toString("ascii",12,16)==="IHDR","Invalid PNG header");
 const colorType=bytes[25];require_([0,2,3,4,6].includes(colorType),"Invalid PNG color type");
 // tRNS may add transparency to gray/RGB/indexed images. Do not falsely claim opaque.
 let alpha=colorType===4||colorType===6;
 for(let o=8;o+12<=bytes.length;){const len=bytes.readUInt32BE(o);require_(len<=bytes.length-o-12,"Truncated PNG chunk");if(bytes.toString("ascii",o+4,o+8)==="tRNS")alpha=true;o+=12+len;}
 return {format:"png",...dimensions(bytes.readUInt32BE(16),bytes.readUInt32BE(20)),alpha};
}
function webpHeader(bytes){
 require_(bytes.length>=30&&bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP"&&bytes.readUInt32LE(4)+8===bytes.length,"Invalid WebP RIFF");
 const type=bytes.toString("ascii",12,16),len=bytes.readUInt32LE(16);
 require_(len<=bytes.length-20,"Truncated WebP chunk");
 if(type==="VP8X"){require_(len>=10,"Truncated WebP extended header");return {format:"webp",...dimensions(bytes.readUIntLE(24,3)+1,bytes.readUIntLE(27,3)+1),alpha:!!(bytes[20]&16)};}
 if(type==="VP8L"){require_(len>=5&&bytes[20]===47,"Invalid WebP lossless header");const v=bytes.readUInt32LE(21);return {format:"webp",...dimensions((v&0x3fff)+1,((v>>>14)&0x3fff)+1),alpha:!!(v&(1<<28))};}
 require_(type==="VP8 "&&len>=10&&bytes[23]===0x9d&&bytes[24]===1&&bytes[25]===0x2a,"Unsupported WebP header");
 return {format:"webp",...dimensions(bytes.readUInt16LE(26)&0x3fff,bytes.readUInt16LE(28)&0x3fff),alpha:false};
}
export function inspectImage(bytes,mime){
 bytes=Buffer.from(bytes);
 require_(bytes.length>0&&bytes.length<=EXPANDED_LIMIT,"Image outside byte budget");
 const header=mime==="image/png"?pngHeader(bytes):mime==="image/jpeg"?jpegHeader(bytes):mime==="image/webp"?webpHeader(bytes):mime==="image/ktx2"?ktxHeader(bytes):null;
 require_(header,"Unsupported declared image MIME "+mime);
 return {...header,mime,bytes:bytes.length,sha256:hash(bytes),rgbaMipEstimate:mipEstimate(header.width,header.height),block4x4MipEstimate:mipEstimate(header.width,header.height,true)};
}
export function checkBasisChannel(header,channel){
 require_(CHANNELS.has(channel)&&header.format==="ktx2","Invalid Basis channel/format");
 const color=COLOR.has(channel);
 require_(header.transfer===(color?2:1)&&header.primaries===(color?1:0),"KTX2 DFD color-space mismatch for "+channel);
 // Project profile: do not accept ETC1S for independent data channels.
 require_(color||header.codec==="UASTC","Y2 data texture requires UASTC");
 require_(!(color||["normal","orm","metallicRoughness"].includes(channel))||header.rgb,"Y2 color/normal/packed ORM requires full RGB DFD channels");
 require_(header.fullMipChain,"Y2 texture variant requires complete mip pyramid");
 require_(Math.max(header.width,header.height)<=2048&&(header.width&(header.width-1))===0&&(header.height&(header.height-1))===0,"Y2 texture variant dimensions must be power of two and <=2048");
 return header;
}

function boundedRead(file,max){const stat=lstatSync(file);require_(stat.isFile()&&!stat.isSymbolicLink()&&stat.size>0&&stat.size<=max,"File outside regular-file byte budget");return readFileSync(file);}
function safeFile(root,name,max=TRANSFER_LIMIT){
 require_(typeof name==="string"&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,180}$/.test(name)&&!name.includes(".."),"Invalid/nonlocal texture filename");
 const file=join(root,name),stat=lstatSync(file);
 require_(stat.isFile()&&!stat.isSymbolicLink()&&stat.size>0&&stat.size<=max,"Asset is not a bounded regular file: "+name);
 return readFileSync(file);
}
const extMime=f=>({".jpg":"image/jpeg",".jpeg":"image/jpeg",".png":"image/png",".webp":"image/webp",".ktx2":"image/ktx2"}[extname(f).toLowerCase()]);
const slots={
 baseColorTexture:"baseColor",emissiveTexture:"emissive",normalTexture:"normal",
 metallicRoughnessTexture:"metallicRoughness",occlusionTexture:"occlusion",
 clearcoatTexture:"data",clearcoatRoughnessTexture:"data",clearcoatNormalTexture:"normal",
 transmissionTexture:"data",thicknessTexture:"data",sheenColorTexture:"baseColor",sheenRoughnessTexture:"data",
 specularTexture:"data",specularColorTexture:"baseColor",iridescenceTexture:"data",iridescenceThicknessTexture:"data",anisotropyTexture:"data",
};
function glbParts(bytes){
 require_(bytes.length>=20&&bytes.length<=EXPANDED_LIMIT&&bytes.toString("ascii",0,4)==="glTF"&&bytes.readUInt32LE(4)===2&&bytes.readUInt32LE(8)===bytes.length,"Invalid complete GLB");
 let doc,bin;
 for(let offset=12;offset<bytes.length;){
  require_(offset+8<=bytes.length,"Truncated GLB chunk");const length=bytes.readUInt32LE(offset),type=bytes.readUInt32LE(offset+4);offset+=8;
  require_(length%4===0&&length<=bytes.length-offset,"GLB chunk outside file");const v=bytes.subarray(offset,offset+length);
  if(type===0x4e4f534a){require_(!doc&&!bin,"Duplicate/out-of-order GLB JSON");doc=JSON.parse(v.toString("utf8"));}
  else if(type===0x004e4942){require_(doc&&!bin,"Duplicate/out-of-order GLB BIN");bin=v;}
  offset+=length;
 }
 require_(doc,"Missing GLB JSON");
 require_(!(doc.buffers??[]).some(x=>x.uri!==undefined)&&!(doc.images??[]).some(x=>x.uri!==undefined),"External dependencies are not accepted");
 if(doc.buffers?.length)require_(doc.buffers.length===1&&bin&&validInteger(doc.buffers[0].byteLength,0,bin.length),"Invalid GLB binary buffer");
 return {doc,bin};
}
export function auditGlb(bytes){
 const {doc,bin}=glbParts(Buffer.from(bytes)),images=doc.images??[],textures=doc.textures??[],views=doc.bufferViews??[],uses=images.map(()=>[]),counts={},warnings=[];
 const parsed=images.map((image,index)=>{
  require_(validInteger(image.bufferView,0,views.length-1),"Invalid image bufferView "+index);
  const view=views[image.bufferView],start=view.byteOffset??0,limit=doc.buffers?.[0]?.byteLength;
  require_(bin&&view.buffer===0&&validInteger(start,0,limit)&&validInteger(view.byteLength,1,limit-start),"Image bufferView outside GLB buffer");
  return {index,name:image.name??"",...inspectImage(bin.subarray(start,start+view.byteLength),image.mimeType)};
 });
 const source=(index,expected)=>{require_(validInteger(index,0,images.length-1),"Invalid texture image source index");if(expected)require_(images[index].mimeType===expected,"Texture extension/source MIME mismatch");return index;};
 textures.forEach((t,i)=>{
  const basis=t.extensions?.KHR_texture_basisu,webp=t.extensions?.EXT_texture_webp;
  if(t.source!==undefined){const index=source(t.source);require_(["image/png","image/jpeg"].includes(images[index].mimeType),"glTF core texture fallback must be PNG/JPEG");}
  if(basis){require_(doc.extensionsUsed?.includes("KHR_texture_basisu"),"Undeclared KHR_texture_basisu");source(basis.source,"image/ktx2");if(t.source===undefined){require_(doc.extensionsRequired?.includes("KHR_texture_basisu"),"Optional KHR_texture_basisu missing PNG/JPEG fallback");warnings.push("Texture "+i+" has no PNG/JPEG fallback; current app cannot activate it.");}}
  if(webp){require_(doc.extensionsUsed?.includes("EXT_texture_webp"),"Undeclared EXT_texture_webp");source(webp.source,"image/webp");if(t.source===undefined){require_(doc.extensionsRequired?.includes("EXT_texture_webp"),"Optional WebP missing PNG/JPEG fallback");warnings.push("Texture "+i+" WebP has no PNG/JPEG fallback.");}}
  require_(t.source!==undefined||basis||webp,"Texture has no image source");
 });
 function walk(material,value,path){
  if(!value||typeof value!=="object")return;
  for(const [key,v] of Object.entries(value)){
   const next=path+"."+key;
   if(key.endsWith("Texture")&&v&&typeof v==="object"&&"index" in v){
    require_(validInteger(v.index,0,textures.length-1),"Invalid material texture index "+next);
    const channel=slots[key]??"unknown";counts[channel]=(counts[channel]??0)+1;
    if(channel==="unknown")warnings.push("Unclassified material slot "+next);
    const t=textures[v.index],basis=t.extensions?.KHR_texture_basisu,webp=t.extensions?.EXT_texture_webp;
    for(const [kind,i] of [["fallback",t.source],["ktx2",basis?.source],["webp",webp?.source]])if(i!==undefined){
     uses[i].push({material,slot:next,channel,texture:v.index,variant:kind});
     if(kind==="ktx2"&&channel!=="unknown")checkBasisChannel(parsed[i],channel);
    }
   }else if(typeof v==="object")walk(material,v,next);
  }
 }
 (doc.materials??[]).forEach((m,i)=>walk(m.name??String(i),m,"material"));
 const unique=new Map();
 parsed.forEach((image,i)=>{
  image.uses=uses[i];
  if(!unique.has(image.sha256))unique.set(image.sha256,image);
  const hasColor=uses[i].some(u=>COLOR.has(u.channel)),hasData=uses[i].some(u=>CHANNELS.has(u.channel)&&!COLOR.has(u.channel));
  if(hasColor&&hasData)warnings.push("Image "+i+" shares color and non-color slots; split semantic variants before conversion.");
 });
 const estimate=[...unique.values()].reduce((acc,img)=>({rgbaMipEstimate:acc.rgbaMipEstimate+img.rgbaMipEstimate,block4x4MipEstimate:acc.block4x4MipEstimate+img.block4x4MipEstimate}),{rgbaMipEstimate:0,block4x4MipEstimate:0});
 return {meshes:doc.meshes?.length??0,materials:doc.materials?.length??0,texturesCount:textures.length,imagesCount:images.length,images:parsed,slots:counts,embeddedImageBytes:parsed.reduce((n,i)=>n+i.bytes,0),uniqueImages:unique.size,...estimate,warnings};
}
export function auditDirectory(root){
 const names=readdirSync(root).sort(),packed=new Set(names.filter(n=>n.endsWith(".glb.gz")).map(n=>n.slice(0,-3))),models=[],images=[];
 for(const name of names){
  if(name.endsWith(".glb.gz")||name.endsWith(".glb")&&!packed.has(name)){
   const raw=safeFile(root,name),decoded=name.endsWith(".gz")?gunzipSync(raw,{maxOutputLength:EXPANDED_LIMIT}):raw;
   let sourceComparison={status:"source-only"};
   if(name.endsWith(".gz")){
    const sourceName=name.slice(0,-3);
    if(!names.includes(sourceName))sourceComparison={status:"gzip-only",sourceFile:sourceName};
    else{
     const sourceBytes=safeFile(root,sourceName,EXPANDED_LIMIT),same=sourceBytes.equals(decoded);
     sourceComparison={status:same?"identical":"different",sourceFile:sourceName,sourceBytes:sourceBytes.length,sourceSha256:hash(sourceBytes)};
     if(!same){
      const a=glbParts(sourceBytes),b=glbParts(decoded);
      sourceComparison.binPayloadIdentical=Boolean(a.bin&&b.bin&&a.bin.equals(b.bin));
      sourceComparison.changedJsonTopLevel=Array.from(new Set([...Object.keys(a.doc),...Object.keys(b.doc)])).filter(k=>JSON.stringify(a.doc[k])!==JSON.stringify(b.doc[k])).sort();
     }
    }
   }
   const model=auditGlb(decoded);
   if(sourceComparison.status==="different")model.warnings.push("Raw source and delivered gzip differ; retain both pins, audit delivered bytes, never silently repackage.");
   else if(sourceComparison.status==="gzip-only")model.warnings.push("Uncompressed source GLB missing; audit delivered gzip only.");
   models.push({file:name,transferBytes:raw.length,decodedBytes:decoded.length,sha256:hash(decoded),sourceComparison,...model});
  }else if(extMime(name))images.push({file:name,...inspectImage(safeFile(root,name),extMime(name))});
 }
 return {schemaVersion:1,mode:"offline-inventory-only",models,images,directoryEntryCount:names.length,notes:["GPU estimates are theoretical byte counts per unique image, not measured GPU residency.","PNG/JPEG headers are not complete image decode tests.","Standalone source images are inventoried, not assumed to be used by the runtime."]};
}
const onlyKeys=(value,keys)=>value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).every(k=>keys.includes(k));
export function validatePlan(doc,root){
 require_(onlyKeys(doc,["schemaVersion","entries"])&&doc.schemaVersion===1&&Array.isArray(doc.entries)&&doc.entries.length>0&&doc.entries.length<=64,"Invalid texture preflight manifest");
 let transfer=0,rgba=0,compressed=0;const ids=new Set(),sources=new Map(),rows=[];
 const fileSpec=(spec,allowed)=>{
  require_(onlyKeys(spec,["file","sha256","bytes","width","height"]),"Missing pinned texture file or unknown field");
  require_(typeof spec.file==="string","Missing texture filename");const mime=extMime(spec.file);require_(allowed.includes(mime),"Unexpected texture file format");
  const actual=inspectImage(safeFile(root,spec.file),mime);
  require_(spec.sha256===actual.sha256&&spec.bytes===actual.bytes&&spec.width===actual.width&&spec.height===actual.height,"Texture manifest pin mismatch for "+spec.file);
  return {file:spec.file,...actual};
 };
 for(const entry of doc.entries){
  require_(onlyKeys(entry,["id","channel","provenance","alpha","source","fallback","ktx2"]),"Unknown texture preflight entry field");
  const {id,channel,provenance,alpha}=entry??{};
  require_(typeof id==="string"&&/^[a-z0-9][a-z0-9._-]{0,63}$/.test(id)&&!ids.has(id)&&CHANNELS.has(channel),"Invalid or duplicate texture id/channel");ids.add(id);
  require_(typeof provenance==="string"&&provenance.trim().length>=8&&provenance.length<=500,"Missing authored channel provenance");
  require_(typeof alpha==="boolean","Explicit alpha contract required");
  const source=fileSpec(entry.source, COLOR.has(channel)?["image/png","image/jpeg"]:["image/png"]);
  const fallback=fileSpec(entry.fallback, COLOR.has(channel)&&!alpha?["image/png","image/jpeg"]:["image/png"]);
  const ktx2=checkBasisChannel(fileSpec(entry.ktx2,["image/ktx2"]),channel);
  require_(source.width===fallback.width&&source.height===fallback.height&&source.width===ktx2.width&&source.height===ktx2.height,"Texture source/variant dimensions mismatch");
  require_(!alpha||source.alpha&&fallback.alpha&&ktx2.alpha,"Alpha texture requires alpha-capable source, fallback and KTX2 DFD");
  for(const variant of [source,fallback,ktx2]){const other=sources.get(variant.sha256);require_(!other||other===channel,"Source or variant reused under incompatible semantic channels");sources.set(variant.sha256,channel);}
  require_(COLOR.has(channel)?true:entry.alpha===false,"Y2 data texture profile expects no sampled alpha");
  transfer+=fallback.bytes+ktx2.bytes;rgba+=fallback.rgbaMipEstimate;compressed+=ktx2.block4x4MipEstimate;
  rows.push({id,channel,provenance,alpha,source,fallback,ktx2});
 }
 require_(transfer<=TRANSFER_LIMIT&&rgba<=EXPANDED_LIMIT,"Texture pack exceeds transfer/expanded budget; split packs");
 return {schemaVersion:1,mode:"offline-preflight-only",entries:rows,transferBytesWorstCase:transfer,rgbaMipEstimate:rgba,block4x4MipEstimate:compressed,activationReady:false,notes:["File hashes, semantic declarations and structural headers verified only. Actual source provenance/normal/ORM semantics, pixel/alpha quality, browser/transcode/CSP/GPU and integration still require independent approval."]};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const [mode,a,b]=process.argv.slice(2);
 try{
  let result;
  if(mode==="audit"&&a&&!b)result=auditDirectory(resolve(a));
  else if(mode==="preflight"&&a&&b)result=validatePlan(JSON.parse(boundedRead(a,256*1024).toString("utf8")),resolve(b));
  else if(mode==="inspect"&&a&&b)result=checkBasisChannel(inspectImage(boundedRead(a,TRANSFER_LIMIT),"image/ktx2"),b);
  else throw Error("Usage: node scripts/texture-pipeline-audit.mjs audit <asset-dir> | preflight <manifest.json> <asset-dir> | inspect <file.ktx2> <channel>");
  console.log(JSON.stringify(result,null,2));
 }catch(error){console.error(error.message);process.exitCode=1;}
}
