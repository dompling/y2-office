/** Lower the pixel workload, not object completeness. */
export function qualityProfile(width:number,height:number,dpr:number,software:boolean,cap:number) {
  const phone = width < 820;
  const pixelBudget = software ? 420_000 : phone ? 1_100_000 : 2_300_000;
  const ceiling = software ? 0.85 : phone ? 1.5 : cap;
  const ratio = Math.max(0.5, Math.min(dpr || 1, ceiling,
    Math.sqrt(pixelBudget / Math.max(1,width*height))));
  return {phone,ratio,shadows: !software && !phone, minRatio:software?0.5:0.75,
    targetMs:software?50:phone?33.33:16.67};
}
