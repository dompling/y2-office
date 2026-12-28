/** Browsers may suppress click after a canvas swipe. Confirm only an
 * actual single, short, stationary touch ending on the same button.
 * Mouse/keyboard retain native click. A following synthetic click is
 * ignored so one physical gesture cannot create two actions. */
export class CardroomTouchGate {
 private touches=new Set<number>();
 private multi=false;
 private tap:{id:number;target:object;x:number;y:number;at:number;valid:boolean}|null=null;
 private committedAt=-Infinity;
 down(id:number){this.touches.add(id);if(this.touches.size>1){this.multi=true;if(this.tap)this.tap.valid=false;}}
 up(id:number){this.touches.delete(id);if(this.tap?.id===id)this.tap=null;if(!this.touches.size)this.multi=false;}
 start(id:number,target:object,x:number,y:number,at:number){if(!this.multi&&this.touches.size===1&&this.touches.has(id))this.tap={id,target,x,y,at,valid:true};}
 move(id:number,x:number,y:number){const t=this.tap;if(t?.id===id&&Math.hypot(x-t.x,y-t.y)>10)t.valid=false;}
 cancel(id:number){if(this.tap?.id===id)this.tap=null;}
 finish(id:number,target:object,x:number,y:number,at:number){
  const t=this.tap;this.tap=null;
  const valid=!!t&&t.valid&&t.id===id&&t.target===target&&!this.multi&&this.touches.size===1&&at-t.at<800&&Math.hypot(x-t.x,y-t.y)<=10;
  // Suppress a legacy click even for a rejected touch (e.g. a drag).
  this.committedAt=at;
  return valid;
 }
 mouseDown(){this.committedAt=-Infinity;}
 suppressClick(at:number,detail:number){return detail!==0&&at-this.committedAt<900;}
 clear(){this.touches.clear();this.multi=false;this.tap=null;}
}
