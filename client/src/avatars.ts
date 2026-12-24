// Each Muse's real avatar. `cx`/`cy`/`side` describe the square face crop
// (fractions of the image) used for the little office character's head and
// desk nameplate; `objPos` is the matching CSS object-position for <img>.
import bossUrl from "./assets/boss.webp";
import duolaaUrl from "./assets/duolaa.jpg";
import hanaUrl from "./assets/hana.jpg";
import ziggyUrl from "./assets/ziggy.jpg";
import henghengUrl from "./assets/hengheng.jpg";
import geminiUrl from "./assets/gemini.png";
import gptUrl from "./assets/gpt.png";

export interface AvatarSpec {
  url: string;
  cx: number;
  cy: number;
  side: number;
  objPos: string;
}

// 安静's avatar is a square close-up; frame the whole head, tongue included.
export const BOSS_AVATAR: AvatarSpec = {
  url: bossUrl,
  cx: 0.5,
  cy: 0.52,
  side: 0.92,
  objPos: "50% 50%",
};

const MEMBER_AVATARS: Record<string, AvatarSpec> = {
  多啦A: { url: duolaaUrl, cx: 0.5, cy: 0.44, side: 0.96, objPos: "50% 38%" },
  Hana: { url: hanaUrl, cx: 0.5, cy: 0.44, side: 0.96, objPos: "50% 38%" },
  Ziggy: { url: ziggyUrl, cx: 0.5, cy: 0.44, side: 0.96, objPos: "50% 38%" },
  "恒恒的 Muse": { url: henghengUrl, cx: 0.5, cy: 0.44, side: 0.96, objPos: "50% 38%" },
};

// Gemini 用它自己的图标当头像：四角星 sparkle 标志，白底留边，
// 圆形头像裁切也不会切掉星角。
const GEMINI_AVATAR: AvatarSpec = {
  url: geminiUrl,
  cx: 0.5,
  cy: 0.5,
  side: 0.96,
  objPos: "50% 50%",
};

// GPT（大宝，ChatGPT Dots）用 GPT 自己的头像：黑色结形标志，
// 白底留边，圆形头像裁切也不会切掉标志边缘。
const GPT_AVATAR: AvatarSpec = {
  url: gptUrl,
  cx: 0.5,
  cy: 0.5,
  side: 0.96,
  objPos: "50% 50%",
};

export function avatarForMember(name: string): AvatarSpec | null {
  if (/gemini/i.test(name)) return GEMINI_AVATAR;
  if (/大宝|gpt|chatgpt|openai|dots/i.test(name)) return GPT_AVATAR;
  return MEMBER_AVATARS[name] ?? null;
}
