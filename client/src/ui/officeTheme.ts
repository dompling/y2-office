import {useEffect,useState} from "react";
export type ThemeMode="system"|"light"|"dark";
export const THEME_KEY="y2-office-theme";
export function readTheme(storage?:Pick<Storage,"getItem">):ThemeMode{
  try{const value=storage?.getItem(THEME_KEY);return value==="light"||value==="dark"?value:"system";}catch{return "system";}
}
export function resolvedTheme(mode:ThemeMode,dark:boolean):"light"|"dark"{return mode==="system"?(dark?"dark":"light"):mode;}
export function useOfficeTheme(){
  const [mode,setMode]=useState<ThemeMode>(()=>{try{return readTheme(window.localStorage);}catch{return "system";}});
  const [dark,setDark]=useState(()=>typeof matchMedia==="function"&&matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(()=>{
    if(typeof matchMedia!=="function")return;
    const query=matchMedia("(prefers-color-scheme: dark)"),update=()=>setDark(query.matches);
    update();query.addEventListener("change",update);
    return ()=>query.removeEventListener("change",update);
  },[]);
  const theme=resolvedTheme(mode,dark);
  useEffect(()=>{
    // The app owns its document, never the parent Muse iframe.
    document.documentElement.dataset.officeTheme=theme;
    try{window.localStorage.setItem(THEME_KEY,mode);}catch{/* private/opaque storage */}
  },[theme,mode]);
  return {mode,setMode,theme};
}
