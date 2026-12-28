import {PerspectiveCamera,Vector3} from "three";
import assert from "node:assert/strict";
export function sceneHud(page,phone,canvas,act){
 const btn=n=>page.getByRole("button",{name:n,exact:true});
 const gear=async(open)=>{const b=btn("场景设置");if((await b.getAttribute("aria-expanded")==="true")!==open)await act(b);};
 const choose=async n=>{await gear(true);await act(btn(n));await gear(false);};
 const settle=()=>page.waitForTimeout(1000);
 const god=async(f="0")=>{await choose("全屋俯瞰（一次定位）");await settle();await choose(f==="all"?"显示双层全屋":"只看"+(Number(f)+1)+"F");await settle();};
 const point=async(target)=>{
  await gear(false);const pose=JSON.parse((await canvas()).manualCameraPose),rect=await page.locator("canvas").first().boundingBox();
  const cam=new PerspectiveCamera(pose.fov,rect.width/rect.height,.05,1000);cam.position.set(...pose.position);if(pose.up)cam.up.set(...pose.up);cam.lookAt(new Vector3(...pose.target));cam.updateMatrixWorld(true);
  const v=new Vector3(...target).project(cam),x=rect.x+(v.x+1)*rect.width/2,y=rect.y+(1-v.y)*rect.height/2;
  const element=await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.tagName,[x,y]);
  assert.equal(element,"CANVAS","visible target must be actual canvas: "+JSON.stringify({target,x,y,element}));
  if(phone)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
  await page.waitForTimeout(300);return {target,x,y,element,dest:(await canvas()).navigationTarget};
 };
 return {btn,gear,choose,god,point,settle};
}
