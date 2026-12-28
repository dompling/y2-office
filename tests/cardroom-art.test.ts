import {test} from "node:test";
import assert from "node:assert/strict";
import {cardFace,drawCardroomBoard} from "../client/src/world/runtime/cardroomArt";
test("face splitting retains exact card and tile labels and distinct accessible suit colors",()=>{
 for(const t of ["10♠","A♥","J♦","2♣","1万","9筒","5条","🀫","·"]){const f=cardFace(t);assert.equal(f.rank+f.suit,t);assert.ok(f.color.startsWith("#"));}
 assert.notEqual(cardFace("5条").color,cardFace("5万").color);assert.notEqual(cardFace("A♥").color,cardFace("A♠").color);
});
test("public texture paints only public information with rounded faces and bounded cell coordinates",()=>{
 const labels:string[]=[],rounds:number[][]=[];const gradient={addColorStop(){}};const ctx:any=new Proxy({},{get(_t,k){if(k==="createLinearGradient"||k==="createRadialGradient")return()=>gradient;if(k==="fillText")return(x:string)=>labels.push(x);if(k==="roundRect")return(...a:number[])=>rounds.push(a);return()=>{};},set(){return true;}});
 drawCardroomBoard(ctx,{game:"poker",board:["A♥","10♣"],pot:12,phase:"翻牌"});assert.ok(labels.includes("A"));assert.ok(labels.includes("♥"));assert.ok(!labels.includes("PRIVATE"));assert.ok(rounds.every(([x,y,w,h])=>x>=0&&y>=0&&x+w<=1024&&y+h<=512));assert.ok(rounds.length>=5);
 labels.length=0;rounds.length=0;drawCardroomBoard(ctx,{game:"mahjong",board:Array(24).fill("9条"),pot:0,phase:"出牌",wallCount:70});assert.ok(labels.includes("9"));assert.ok(labels.includes("条"));assert.ok(rounds.every(([x,y,w,h])=>x>=0&&y>=0&&x+w<=1024&&y+h<=512));
});
