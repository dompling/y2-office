import type {CardroomGame} from "./tableLayout";
export type CardroomSeat={actorId:number;seatId:string;index:number;name:string;robot:boolean};
export type GameView={
 kind:CardroomGame;phase:string;turn:number;done:boolean;hand:string[];board:string[];
 players:{index:number;points:number;count:number;status:string;bet:number;revealed?:string[];delta?:number}[];
 legal:{kind:string;label:string;value?:number}[];log:string[];summary:string;pot:number;
};
export type CardroomRoundView={id:string;version:number;revision:number;game:CardroomGame;actorId:number;seatId:string;phase:"seating"|"playing"|"finished"|"closed";seats:CardroomSeat[];gameView:GameView|null};
export type CardroomRoundRequest={roundId:string;version:number;requestId:string};
export type CardroomPrepareRequest={revision:number;game:CardroomGame;seatId:string;actorId:number;requestId:string};
export type CardroomPlayRequest=CardroomRoundRequest&{kind:string;value:number};
export type CardroomReply={content:string};
export type CardroomRpc={
 read:()=>Promise<CardroomReply>;prepare:(v:CardroomPrepareRequest)=>Promise<CardroomReply>;
 start:(v:CardroomRoundRequest)=>Promise<CardroomReply>;play:(v:CardroomPlayRequest)=>Promise<CardroomReply>;
 leave:(v:CardroomRoundRequest)=>Promise<CardroomReply>;
};
