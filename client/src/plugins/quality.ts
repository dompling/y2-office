/** Bound actual drawing-buffer pixels, retain readable geometry on phones,
 * and scale up against the target cadence rather than a desktop-only 17ms. */
export function qualityProfile(width:number,height:number,dpr:number,software:boolean,cap:number) {
  const phone=width<820;
  const pixelBudget=software?(phone?450_000:700_000):phone?1_500_000:2_300_000;
  const ceiling=software?(phone?1.12:.85):phone?1.75:cap;
  const ratio=Math.min((dpr||1),ceiling,Math.sqrt(pixelBudget/Math.max(1,width*height)));
  // A normal-sized phone should render at least at native CSS resolution,
  // not fall to half a CSS pixel and stretch four times on a 2× display.
  // Larger surfaces remain capped by the same explicit pixel budget.
  const minRatio=Math.min(ratio,phone?1:software?.6:.85);
  return {phone,ratio,shadows:!software&&!phone,minRatio,targetMs:software?66.67:phone?33.33:16.67};
}
