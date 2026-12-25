/** The seven Muse portraits committed with the office assets. They are
 * embedded at build time to avoid deployment-relative HTTP image failures.
 * Original local role illustrations remain the offline decode fallback. */
import type { AssetPlugin } from "./types";
import { musePortraits } from "./.compiled-delivery/portraits";
const styles = {
  boss: {label:"安静",hair:"#f8f4e9",coat:"#195c46",accent:"#e6b955",mark:"♛"},
  duolaa:{label:"多啦A",hair:"#315b8e",coat:"#54b9d0",accent:"#ffe3a1",mark:"D"},
  hana:{label:"Hana",hair:"#b56382",coat:"#f2a6b2",accent:"#fff4dc",mark:"H"},
  ziggy:{label:"Ziggy",hair:"#a75739",coat:"#384454",accent:"#e9bb64",mark:"Z"},
  hengheng:{label:"恒恒",hair:"#4a8077",coat:"#b17a4c",accent:"#eaf1d8",mark:"H"},
  gemini:{label:"Gemini",hair:"#6864a1",coat:"#89bfc4",accent:"#f7cde4",mark:"G"},
  dabao:{label:"大宝",hair:"#334957",coat:"#388e82",accent:"#f1db9d",mark:"D"},
} as const;
export type PortraitId=keyof typeof styles;
export const portraitPlugin: AssetPlugin={
  id:"role-portraits",kind:"portrait",version:1,label:"岗位头像",
  capabilities:["embedded-muse-portraits","original-svg","offline"],assets:[],
  credits:["Muse portraits in the project source","Y2 original role-inspired navigation illustration (fallback)"],
};
const cache=new Map<PortraitId,string>();
function fallbackPortraitUrl(id:PortraitId) {
  const existing=cache.get(id);
  if(existing)return existing;
  const p=styles[id];
  const detail=id==="boss"?'<path d="M42 31l4-17 12 8 6-14 9 14 11-8 4 17z" fill="#e6b955" stroke="#8e5a30" stroke-width="2"/>':
    id==="hana"?'<path d="M86 38l15-9-1 24-14-9-8 5-9-17 13 3z" fill="#f5a9c2"/>' :
    id==="ziggy"?'<rect x="44" y="60" width="18" height="13" rx="5" fill="none" stroke="#334454" stroke-width="3"/><rect x="68" y="60" width="18" height="13" rx="5" fill="none" stroke="#334454" stroke-width="3"/><path d="M62 65h6" stroke="#334454" stroke-width="2"/>' :
    id==="gemini"?'<path d="M90 35q2 12 13 15-11 2-13 13-3-11-13-13 10-3 13-15z" fill="#ffdfa4"/>' :
    id==="dabao"?'<path d="M33 63C33 27 96 27 96 63" fill="none" stroke="#384354" stroke-width="5"/><rect x="27" y="58" width="10" height="20" rx="4" fill="#384354"/><rect x="92" y="58" width="10" height="20" rx="4" fill="#384354"/>' :
    id==="duolaa"?'<circle cx="96" cy="49" r="7" fill="#e5b85c" stroke="#76532c" stroke-width="2"/>' :
    '<ellipse cx="81" cy="106" rx="5" ry="8" fill="#6d492f" transform="rotate(-30 81 106)"/>';
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="25" fill="#ecdfcb"/><circle cx="64" cy="67" r="53" fill="#fff9ee"/><path d="M29 50L24 19 49 32M79 32l24-13-5 31" fill="${p.hair}" stroke="#514139" stroke-width="2.5" stroke-linejoin="round"/><path d="M35 22l15 17-12 3zM94 22L79 39l12 3z" fill="#f4b9b5"/><path d="M31 111q3-23 33-23t33 23v17H31" fill="${p.coat}" stroke="#514139" stroke-width="2.5"/><ellipse cx="64" cy="62" rx="36" ry="37" fill="#ffe2c6" stroke="#514139" stroke-width="2.5"/><path d="M28 60q-4-39 36-39 42 0 37 39-16-3-23-19-5 17-18 18l4-15q-17 17-36 16z" fill="${p.hair}" stroke="#514139" stroke-width="2" stroke-linejoin="round"/><ellipse cx="49" cy="67" rx="5.3" ry="8.1" fill="#3f393b"/><ellipse cx="79" cy="67" rx="5.3" ry="8.1" fill="#3f393b"/><circle cx="47.5" cy="64.5" r="2" fill="#fff"/><circle cx="77.5" cy="64.5" r="2" fill="#fff"/><path d="M59 80q5 4 10 0" fill="none" stroke="#9d6358" stroke-width="2" stroke-linecap="round"/><ellipse cx="40" cy="78" rx="7" ry="3" fill="#eda7a0" opacity=".65"/><ellipse cx="88" cy="78" rx="7" ry="3" fill="#eda7a0" opacity=".65"/>${detail}<circle cx="64" cy="111" r="12" fill="${p.accent}" stroke="#fff9ee" stroke-width="2"/><text x="64" y="115" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="12" fill="#3c413c">${p.mark}</text></svg>`;
  const url="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
  cache.set(id,url);
  return url;
}

export function portraitUrl(id:PortraitId) {
  return musePortraits[id] ?? fallbackPortraitUrl(id);
}
/** Use a known embedded fallback only. A second decode error never loops. */
export function recoverPortraitImage(image:HTMLImageElement) {
  for(const id of Object.keys(musePortraits) as PortraitId[]){
    if(image.getAttribute("src")!==musePortraits[id])continue;
    image.src=fallbackPortraitUrl(id);
    return;
  }
}
