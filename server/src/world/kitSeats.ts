import type {Slot} from "./blueprint";
export function kitSeats(asset:string):Slot[]{
  // Measured cushion heights and local offsets on the bundled v1 meshes.
  const slot=(x:number,y:number):Slot=>({id:x<0?"left":x>0?"right":"center",verb:"sit",
    local:[x,y,75],approach:[x,0,900]});
  switch(asset){
    case "day-bed":return [{id:"bed",verb:"sit",local:[0,460,0],approach:[0,0,950]}];
    case "work-chair":return [{id:"work",verb:"sit",local:[0,450,0],approach:[500,0,0]}];
    case "loungechair":return [slot(0,442)];
    case "loungesofa":return [slot(-400,432),slot(400,432)];
    default:return [];
  }
}
