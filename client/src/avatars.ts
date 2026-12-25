// Muse's seven committed portraits are embedded; the original role SVGs
// are retained as a decode fallback. The role mapping remains unchanged.
import { portraitUrl, recoverPortraitImage, type PortraitId } from "./plugins/portraits";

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

export function onAvatarError(event: {currentTarget: HTMLImageElement}) {
  recoverPortraitImage(event.currentTarget);
}
