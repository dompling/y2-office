const swatches=[
  ["松石","#27796e"],["雾蓝","#5184ae"],["陶红","#b4513c"],["蜂蜜","#e3a344"],
  ["奶油","#f4dfbc"],["深灰","#444652"]
] as const;
export function Palette({value,change}:{value:string;change:(v:string)=>void}){
  return <nav aria-label="色板">
    {swatches.map(([name,color])=><button type="button" key={color} aria-label={name} title={name}
      aria-pressed={value===color} onClick={()=>change(color)}
      style={{background:color,color:color==="#f4dfbc"||color==="#e3a344"?"#243f38":"white",
        width:40,height:40,padding:0,border:"2px solid #ffffff",boxShadow:value===color?"0 0 0 2px #183f39":"none"}}>
      {value===color?"✓":""}</button>)}
    <input aria-label="自定义颜色" type="color" value={value} onChange={e=>change(e.target.value)} style={{width:42,height:38}}/>
  </nav>;
}
