import type {MapStair} from "../maps/types";
import {stairHeight,stairInterior,stairLane,type WorldPoint} from "./navigationSurface";
import {CAMERA_ZOOM,godFitDistance,viewFov,zoomLimit,type CameraBounds,type ManualCameraPose} from "./cameraInput";

export type FloorFocus="all"|"0"|"1";
export type ActorFloor="0"|"1"|"stairs";
/** Use authoritative world support, not rounded height alone or the
 * interpolated model pose. Both floor views retain the connecting stairs. */
export function actorFloor(point:WorldPoint,floors:number,height:number,stair?:MapStair):ActorFloor{
  if(floors>1&&stair&&stairLane(stair,point.x)&&stairInterior(stair,point.z)&&
    Math.abs(point.y-stairHeight(stair,height,point.z))<.25)return "stairs";
  return floors>1&&point.y>=height/2?"1":"0";
}
export function godActorVisible(focus:FloorFocus,location:ActorFloor){
  return focus==="all"||location==="stairs"||location===focus;
}
export function godFloorBounds(bounds:CameraBounds,focus:FloorFocus,floors:number,height:number):CameraBounds{
  const single=focus!=="all"&&floors>1;
  return {...bounds,y0:single?Number(focus)*height:0,y1:single?(Number(focus)+1)*height:floors*height};
}
/** Ordinary floor buttons only change the vertical target. Explicit fit is
 * a separate operation, keeping the user's angle but fitting both axes. */
export function centerGodFloor(pose:ManualCameraPose,focus:FloorFocus,floors:number,height:number):ManualCameraPose{
  return {...pose,target:[pose.target[0],focus==="all"?floors*height/2:(Number(focus)+.5)*height,pose.target[2]]};
}
export function fitGodFloor(pose:ManualCameraPose,bounds:CameraBounds,aspect:number):ManualCameraPose{
  const target=[(bounds.x0+bounds.x1)/2,(bounds.y0+bounds.y1)/2,(bounds.z0+bounds.z1)/2] as const;
  // The render rig's yaw describes the viewing direction; the fit helper
  // expects the opposite, camera-back direction.
  const distance=zoomLimit(godFitDistance(bounds,target,pose.yaw-Math.PI,pose.elevation,viewFov(aspect,"god",1),aspect),CAMERA_ZOOM.god,21);
  return {...pose,target,distance,zoomDistance:distance};
}
