import type {CardroomGame} from "../../../../server/src/games/tableLayout";
export function cardFace(text:string){
 const m=/^(10|[2-9AJQK])([♠♥♦♣])$/.exec(text);if(m)return {rank:m[1]!,suit:m[2]!,kind:"poker",color:/[♥♦]/.test(m[2]!)?"#a62634":"#233c42"};
 const t=/^([1-9])([万筒条])$/.exec(text);if(t)return {rank:t[1]!,suit:t[2]!,kind:"mahjong",color:t[2]==="万"?"#a52d32":t[2]==="筒"?"#225d7f":"#176448"};
 return {rank:text,suit:"",kind:"back",color:"#28483e"};
}
type PublicBoard={game:CardroomGame;board:readonly string[];pot:number;phase:string;wallCount?:number};
function gradient(c:CanvasRenderingContext2D,x:number,y:number,h:number,top:string,bottom:string){const g=c.createLinearGradient(x,y,x,y+h);g.addColorStop(0,top);g.addColorStop(1,bottom);return g;}
function rounded(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number,fill:string|CanvasGradient,stroke?:string){c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=2;c.stroke();}}
function face(c:CanvasRenderingContext2D,t:string,x:number,y:number,w:number,h:number,game:CardroomGame){
 const poker=game==="poker",back=t==="·"||t==="🀫",ink=cardFace(t);
 rounded(c,x,y+5,w,h,12,"#183f36");rounded(c,x,y,w,h,12,gradient(c,x,y,h,back?"#527e70":"#fffdf5",back?"#255447":"#e6d4ad"),back?"#a5c3a3":"#b9a47b");
 rounded(c,x+5,y+5,w-10,h-12,9,gradient(c,x,y,h,back?"#325f53":"#ffffff",back?"#416b60":"#f8efd9"),back?"#d4bb7c":"#fffdf3");
 c.fillStyle=back?"#d8bc7d":ink.color;c.textAlign="center";c.textBaseline="middle";
 if(back){c.font="bold 48px system-ui";c.fillText("◇",x+w/2,y+h/2);return;}
 if(poker){c.font="bold 34px system-ui";c.fillText(ink.rank,x+24,y+28);c.font="bold 64px system-ui";c.fillText(ink.suit,x+w/2,y+h*.54);c.font="bold 28px system-ui";c.fillText(ink.rank,x+w-25,y+h-24);}
 else{c.font="bold 39px system-ui";c.fillText(ink.rank,x+w/2,y+h*.31);c.font="bold 34px system-ui";c.fillText(ink.suit,x+w/2,y+h*.67);}
}
/** Only public data is accepted by this single-table-texture painter. */
export function drawCardroomBoard(c:CanvasRenderingContext2D,g:PublicBoard){
 const poker=g.game==="poker";const color=c.createRadialGradient(512,238,70,512,238,570);color.addColorStop(0,poker?"#397563":"#4b7d79");color.addColorStop(1,poker?"#164c40":"#245455");c.fillStyle=color;c.fillRect(0,0,1024,512);
 // Fine felt grain at native texture scale, not another texture or draw mesh.
 c.lineWidth=1;c.strokeStyle="#ffffff09";c.beginPath();for(let i=0;i<1024;i+=12){c.moveTo(i,0);c.lineTo(i,512);}for(let i=0;i<512;i+=12){c.moveTo(0,i);c.lineTo(1024,i);}c.stroke();
 c.strokeStyle="#d3b17b";c.lineWidth=5;c.beginPath();c.roundRect(20,20,984,472,25);c.stroke();c.strokeStyle="#e9d8ab88";c.lineWidth=2;c.beginPath();c.roundRect(30,30,964,452,20);c.stroke();
 c.textAlign="center";c.textBaseline="middle";c.font="bold 40px system-ui";c.fillStyle="#fff1ce";c.fillText(poker?"TEXAS · "+g.pot+" pts":"四川麻将 · 公共牌河",512,59);
 const board=poker?Array.from({length:5},(_,i)=>g.board[i]??"·"):g.board.slice(-24),cols=poker?5:8,w=poker?155:106,h=poker?215:108;
 if(!poker){const count=Math.min(12,Math.ceil((g.wallCount??0)/5));for(let i=0;i<count;i++)for(const x of [34,950]){rounded(c,x,92+i*30,39,24,4,gradient(c,x,92+i*30,24,"#eef1dc","#91ba99"),"#426859");}}
 board.forEach((t,i)=>{const row=Math.floor(i/cols),col=i%cols,count=Math.min(cols,board.length-row*cols);face(c,t,(1024-count*w)/2+col*w+5,94+row*h,w-10,h-14,g.game);});
 if(poker){for(let i=0;i<Math.min(6,Math.ceil(g.pot/6));i++){const x=140+i*28,y=391-i%3*8;c.fillStyle="#143b32";c.beginPath();c.ellipse(x,y+5,22,13,0,0,Math.PI*2);c.fill();c.fillStyle=gradient(c,x,y-13,26,i%2?"#f4d486":"#b5dec4",i%2?"#b18040":"#478674");c.beginPath();c.ellipse(x,y,22,13,0,0,Math.PI*2);c.fill();c.strokeStyle="#eadaba";c.lineWidth=2;c.stroke();}c.font="bold 34px system-ui";c.fillStyle="#ffe4ac";c.fillText("本局免费积分 · "+g.phase,512,410);}
}
