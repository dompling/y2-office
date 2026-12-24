// Original, offline role icons. The former static imports referred to seven
// private/product avatars absent from this public repository. A real account
// photo can be added through an explicitly licensed portrait plugin later;
// no unrelated Muse profile photos are copied into the public project.
import { portraitUrl, type PortraitId } from "./plugins/portraits";

export interface AvatarSpec {
  url: string; cx: number; cy: number; side: number; objPos: string;
}
function avatar(id:PortraitId):AvatarSpec {
  return {url:portraitUrl(id),cx:.5,cy:.5,side:.95,objPos:"50% 50%"};
}
export const BOSS_AVATAR=avatar("boss");
const MEMBER_AVATARS:Record<string,AvatarSpec>={
  多啦A:avatar("duolaa"),Hana:avatar("hana"),Ziggy:avatar("ziggy"),
  "恒恒的 Muse":avatar("hengheng"),
};
const GEMINI_AVATAR=avatar("gemini"),GPT_AVATAR=avatar("dabao");
export function avatarForMember(name:string):AvatarSpec|null {
  if(/gemini/i.test(name))return GEMINI_AVATAR;
  if(/大宝|gpt|chatgpt|openai|dots/i.test(name))return GPT_AVATAR;
  return MEMBER_AVATARS[name]??null;
}
