import { Texture } from "three";
import { GLTFLoader,type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { disposeObjectTrees } from "./disposal";

function asDataUrl(blob:Blob):Promise<string>{
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>typeof reader.result==="string"?resolve(reader.result):reject(new Error("Image data URL missing"));
    reader.onerror=()=>reject(new Error("Image data URL read failed"));
    reader.readAsDataURL(blob);
  });
}
async function decodeHtmlImage(blob:Blob):Promise<HTMLImageElement>{
  const url=await asDataUrl(blob);
  return new Promise((resolve,reject)=>{
    const image=new Image();
    const finish=(error?:Error)=>{
      clearTimeout(timer);image.onload=null;image.onerror=null;
      if(error){image.removeAttribute("src");reject(error);}else resolve(image);
    };
    const timer=setTimeout(()=>finish(new Error("Embedded image data URL timed out")),15000);
    image.onload=()=>image.naturalWidth>0&&image.naturalHeight>0?finish():finish(new Error("Embedded image has no pixels"));
    image.onerror=()=>finish(new Error("Embedded image data URL could not decode (check image bytes or img-src CSP)"));
    image.src=url;
  });
}

/** Decode validated asset bytes; no object URL, fetch or external image URI.
 * Match Three r161's glTF bitmap loader orientation, alpha and color options.
 * Older browsers may reject createImageBitmap/options: try the same bytes as
 * a data:image URI without changing CSP. Never substitute a white texture. */
export async function decodeEmbeddedTexture(bytes:ArrayBuffer,mime:string):Promise<Texture>{
  if(mime!=="image/png"&&mime!=="image/jpeg")throw new Error("Unsupported embedded texture MIME: "+mime);
  const blob=new Blob([bytes],{type:mime});
  let image:ImageBitmap|HTMLImageElement|undefined;
  if(typeof createImageBitmap==="function"){
    try{
      const bitmap=await createImageBitmap(blob,{imageOrientation:"none",premultiplyAlpha:"none",colorSpaceConversion:"none"});
      if(bitmap.width>0&&bitmap.height>0)image=bitmap;
      else bitmap.close();
    }catch{/* Same validated bytes via the HTML decoder below. */}
  }
  image??=await decodeHtmlImage(blob);
  const texture=new Texture(image);
  texture.userData.mimeType=mime;
  texture.needsUpdate=true;
  return texture;
}

export function disposeDecodedTexture(texture:Texture){
  texture.dispose();
  const image=texture.source.data;
  if(typeof ImageBitmap!=="undefined"&&image instanceof ImageBitmap)image.close();
}

/** GLB-only parser, using the r161 parser plugin hook. Keep Three's existing
 * textureCache, source cloning, filtering, UV transforms, flipY and per-slot
 * colorSpace. loadTextureImage catches failures and returns null in r161;
 * independently remember any failed image so an incomplete scene never mounts.
 */
export async function parseEmbeddedGltf(bytes:ArrayBuffer):Promise<GLTF>{
  const pending=new Map<number,Promise<Texture>>();
  const decoded=new Set<Texture>();
  const failed=new Map<number,Error>();
  let parsed:GLTF|undefined;
  try{
    const loader=new GLTFLoader().register(parser=>{
      const images=parser.json.images??[];
      if((parser.json.buffers??[]).some((def:{uri?:unknown})=>def.uri!==undefined)||
        images.some((def:{uri?:unknown})=>def.uri!==undefined)){
        throw new Error("External GLB dependencies are not supported by the asset plugins");
      }
      parser.loadImageSource=(index)=>{
        const old=pending.get(index);
        if(old)return old.then(texture=>texture.clone());
        const promise=Promise.resolve().then(async()=>{
          const source=images[index];
          if(!source||!Number.isInteger(source.bufferView)||source.bufferView<0)
            throw new Error("Missing embedded image bufferView");
          const image=await decodeEmbeddedTexture(await parser.getDependency("bufferView",source.bufferView),source.mimeType);
          decoded.add(image);
          return image;
        }).catch(error=>{
          const diagnostic=new Error("GLB embedded image "+index+" ("+(images[index]?.mimeType??"unknown MIME")+"): "+(error instanceof Error?error.message:String(error)));
          failed.set(index,diagnostic);
          throw diagnostic;
        });
        pending.set(index,promise);
        return promise;
      };
      const loadTextureImage=parser.loadTextureImage.bind(parser);
      parser.loadTextureImage=async(textureIndex,sourceIndex,imageLoader)=>{
        const texture=await loadTextureImage(textureIndex,sourceIndex,imageLoader);
        if(!texture&&!failed.has(sourceIndex))
          failed.set(sourceIndex,new Error("GLB texture "+textureIndex+" (image "+sourceIndex+") was not loaded"));
        return texture;
      };
      return {name:"Y2_embedded_texture_bytes"};
    });
    parsed=await loader.parseAsync(bytes,"");
    if(failed.size)throw new Error(Array.from(failed.values(),error=>error.message).join("; "));
    return parsed;
  }catch(error){
    // If the parser failed for another reason, some image decodes may still be
    // finishing. Keep them local and close them before handing failure back.
    await Promise.allSettled(pending.values());
    if(parsed)disposeObjectTrees(parsed.scenes);
    for(const texture of decoded)disposeDecodedTexture(texture);
    throw error;
  }
}
