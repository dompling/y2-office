import * as T from "three";
import {sky} from "./environment";
import type {Preview} from "../editor/room";

export function daylight(scene:T.Scene,v:Preview){
  const sun=scene.children.find((o):o is T.DirectionalLight=>o instanceof T.DirectionalLight)!;
  const fill=scene.children.find((o):o is T.HemisphereLight=>o instanceof T.HemisphereLight)!;
  const lamps=[new T.PointLight(0xffbf76,0,7),new T.PointLight(0xffce89,0,7)];
  scene.add(...lamps);
  const fixtures=v.parcel.furniture.filter(f=>["lamproundfloor","lampsquarefloor","bedside-lamp"].includes(f.asset.id));
  let previous="";
  return (minutes:number,floor:number,simple:boolean)=>{
    const env=sky(minutes);
    const next=[env.night,env.weather,env.season,floor,simple].join();
    if(previous===next)return;
    previous=next;
    const night=!simple&&env.night;
    sun.intensity=simple?1.5:night ? .35:env.weather==="晴"?1.5:.94;
    fill.intensity=night ? .98:1.8;
    fill.color.setHex(night?0x94bafa:0xffffff);
    sun.color.setHex(night?0x9eb7eb:simple?0xfff3d9:env.season==="秋"?0xffd6ad:env.weather==="雪"?0xe1f7ff:0xfff3d9);
    const active=fixtures.filter(f=>f.floor===floor);
    lamps.forEach((lamp,i)=>{
      const f=active[i];
      lamp.intensity=night&&f?8:0;
      if(f)lamp.position.set(f.at[0],f.at[1]+f.asset.size[1]/1000+.16,f.at[2]);
    });
  };
}
