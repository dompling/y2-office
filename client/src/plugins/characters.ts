import mint from "../assets/mint-template.glb.gz";
import bossDiffuse from "../assets/role-boss.jpg";
import duolaaDiffuse from "../assets/role-duolaa.jpg";
import duolaaAccessory from "../assets/role-duolaa-acc.glb.gz";
import hanaDiffuse from "../assets/role-hana.jpg";
import hanaAccessory from "../assets/role-hana-acc.glb.gz";
import ziggyDiffuse from "../assets/role-ziggy.jpg";
import ziggyAccessory from "../assets/role-ziggy-acc.glb.gz";
import henghengDiffuse from "../assets/role-hengheng.jpg";
import henghengAccessory from "../assets/role-hengheng-acc.glb.gz";
import geminiDiffuse from "../assets/role-gemini.jpg";
import geminiAccessory from "../assets/role-gemini-acc.glb.gz";
import dabaoDiffuse from "../assets/role-dabao.jpg";
import dabaoAccessory from "../assets/role-dabao-acc.glb.gz";
import { glbResource, textureResource, MiB, type AssetResource, type AssetPlugin } from "./types";

export const mintTemplate = glbResource("character/mint-template", mint, 3*MiB, 8*MiB);
const credit = "Mint Chibi Anime Catgirl (CC0-1.0) https://mint.gg/free-3d-models/chibi-anime-catgirl";
export const rigPlugin: AssetPlugin = {
  id: "mint-template", version: 1, kind: "character", label: "Mint 共享骨骼",
  capabilities: ["26 joints", "30 animations", "shared geometry"], assets: [mintTemplate], credits: [credit],
};
export interface RolePlugin extends AssetPlugin {
  kind: "character";
  matches: (person: { name: string; isBoss: boolean }) => boolean;
  diffuse: AssetResource;
  accessory?: AssetResource;
  bossCrown?: boolean;
}
function role(id:string,label:string,matches:RolePlugin["matches"],diffuseUrl:string,
  accessoryUrl?:string,bossCrown=false):RolePlugin {
  const diffuse=textureResource("character/"+id+"/diffuse",diffuseUrl);
  const accessory=accessoryUrl?glbResource("character/"+id+"/accessory",accessoryUrl,MiB,2*MiB):undefined;
  return {id,version:1,kind:"character",label,matches,diffuse,accessory,bossCrown,
    dependencies:["mint-template","role-portraits"],capabilities:["Idle","Walk","SitDown","Typing","Coffee","Wave","Talk","game actions"],
    assets:accessory?[diffuse,accessory]:[diffuse],credits:[credit,"Y2/Dots original role derivatives"]};
}
export const rolePlugins:readonly RolePlugin[]=[
  role("boss","安静",p=>p.isBoss,bossDiffuse,undefined,true),
  role("duolaa","多啦A",p=>/多啦/.test(p.name),duolaaDiffuse,duolaaAccessory),
  role("hana","Hana",p=>/hana/i.test(p.name),hanaDiffuse,hanaAccessory),
  role("ziggy","Ziggy",p=>/ziggy/i.test(p.name),ziggyDiffuse,ziggyAccessory),
  role("hengheng","恒恒",p=>/恒恒/.test(p.name),henghengDiffuse,henghengAccessory),
  role("gemini","Gemini",p=>/gemini/i.test(p.name),geminiDiffuse,geminiAccessory),
  role("dabao","大宝",p=>/大宝|gpt|chatgpt|openai|dots/i.test(p.name),dabaoDiffuse,dabaoAccessory),
];
export function getRolePlugin(p:{name:string;isBoss:boolean}):RolePlugin|undefined {
  return rolePlugins.find(role=>role.matches(p));
}
