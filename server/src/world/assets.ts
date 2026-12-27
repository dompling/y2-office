import type {Vec3} from "./blueprint";

export type PolyCredit={id:string;title:string;author:string;licence:"CC0 1.0";url:string};
export type PolyRow=PolyCredit & {triangles:number;animated:boolean};
export type Asset={id:string;version:number;size:Vec3}&(
  | {source:"fixture"|"kenney"|"studio"}
  | {source:"shelf";rows:number;board:number}
  | {source:"local";mesh:string;poly?:PolyCredit}
);
export function validShelf({size:[w,h,d],rows,board}:Extract<Asset,{source:"shelf"}>){
  return Number.isSafeInteger(rows)&&rows>=1&&rows<=10&&Number.isSafeInteger(board)&&
    board>=12&&board<=60&&w>=300&&w<=2400&&h>=400&&h<=2600&&d>=180&&d<=800&&
    h-(rows+1)*board>=rows*100&&w>2*board;
}
