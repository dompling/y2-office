import * as T from "three";
import type {Preview} from "../editor/room";

// The extruded deck uses metre UVs (x, -z). Bake the finish once, without
// introducing coplanar geometry or changing the walkable surface.
export function finishDeck(scene:T.Scene,{parcel}:Preview){
  const {x1:w,z1:d}=parcel.bounds;
  const releases:(()=>void)[]=[];
  for(const deck of scene.children){
    if(deck.name!=="deck"||!(deck instanceof T.Mesh))continue;
    const floor=deck.userData.floor;
    const tile=document.createElement("canvas");
    tile.width=w*64;tile.height=d*64;
    const ctx=tile.getContext("2d");
    if(!ctx)continue;
    ctx.scale(64,64);
    ctx.fillStyle=parcel.levels[floor]?.finish==="stone"?"#afb5b6":"#ba956f";ctx.fillRect(0,0,w,d);
    const finishName=parcel.levels[floor]?.finish;
    const tones=finishName==="walnut"?["#956748","#a47a58","#aa805c","#9d7554"]:
      finishName==="terracotta"?["#d99872","#d18a65","#ce825f","#df9c78"]:
      finishName==="slate"?["#67777b","#738183","#657579","#718084"]:
      finishName==="stone"?["#c5c7c4","#d2d4cf","#d9d9d3","#cdceca"]:["#eed5af","#ebcda4","#f0d7b2","#ecd1ac"];
    const stone=finishName==="stone"||finishName==="terracotta"||finishName==="slate",sx=stone ? .75:1.8,sz=stone ? .75:.25;
    for(let j=0;j<d/sz;j++)for(let i=0;i<w/sx+1;i++){
      const x=i*sx-(stone?0:(j%3)*.6),z=j*sz;
      ctx.fillStyle=tones[(i*7+j*5+i*j)%4]!;
      ctx.fillRect(x,z,sx-.012,sz-.012);
      ctx.fillStyle="#fff8ed55";ctx.fillRect(x,z,sx-.012,.016);
      if(!stone){
        ctx.fillStyle="#61381a16";
        ctx.fillRect(x+.14+((j*13+i*7)%9)*.09,z+.065,.73,.017);
        ctx.fillRect(x+.23,z+.18,.45+(j%5)*.11,.015);
      }
    }
    for(const wall of parcel.solids){
      if(wall.kind!=="wall"||wall.floor!==floor||wall.bottom>floor*3+.05)continue;
      ctx.fillStyle="#482a1609";
      for(let k=1;k<=6;k++){
        const pad=k*.037;
        ctx.fillRect(wall.x0-pad,wall.z0-pad,wall.x1-wall.x0+2*pad,wall.z1-wall.z0+2*pad);
      }
    }
    const pieces=parcel.furniture.filter(f=>f.floor===floor);
    for(const {asset,at:[x,,z],yaw} of pieces){
      const lounge=asset.id==="tablecoffee"||asset.id==="loungesofa";
      if(!lounge&&asset.id!=="team-table"&&asset.id!=="forum-table")continue;
      const width=lounge?5.5:asset.size[0]/1000+1.5;
      const depth=lounge?3.2:asset.size[2]/1000+(asset.id==="team-table"?1.8:2.8);
      ctx.save();ctx.translate(x,z);ctx.rotate(-yaw);
      if(asset.id==="team-table")ctx.translate(0,.38);
      if(asset.id==="loungesofa")ctx.translate(0,.55);
      ctx.fillStyle=lounge?"#598e83":"#9cbbb0";
      ctx.fillRect(-width/2,-depth/2,width,depth);
      ctx.fillStyle="#f9e5b945";
      for(let u=.35;u<width-.3;u+=.21)for(const side of [-1,1])
        ctx.fillRect(u-width/2,side*(depth/2-.32)-.04,.09,.08);
      ctx.lineWidth=.045;ctx.strokeStyle="#eee1bf";
      for(const t of [.1,.19])ctx.strokeRect(t-width/2,t-depth/2,width-2*t,depth-2*t);
      ctx.restore();
    }
    for(const {asset,at:[x,,z],yaw} of pieces){
      ctx.save();ctx.translate(x+.06,z+.08);ctx.rotate(-yaw);
      ctx.scale(asset.size[0]/1700+.22,asset.size[2]/1700+.22);
      const fade=ctx.createRadialGradient(0,0,.15,0,0,1);
      fade.addColorStop(0,"#39261877");fade.addColorStop(1,"#39261800");
      ctx.fillStyle=fade;ctx.fillRect(-1,-1,2,2);ctx.restore();
    }
    const texture=new T.CanvasTexture(tile);
    texture.colorSpace=T.SRGBColorSpace;texture.repeat.set(1/w,1/d);texture.offset.y=1;
    const finish=new T.MeshLambertMaterial({map:texture,side:T.DoubleSide});
    const original=deck.material;deck.material=finish;
    releases.push(()=>{deck.material=original;finish.dispose();texture.dispose();});
  }
  return ()=>releases.forEach(dispose=>dispose());
}
