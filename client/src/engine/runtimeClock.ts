/** Monotonic bounded simulation time. Browser frames and wall-clock
 * interactions are deliberately separate from authoritative motion ticks. */
export const SIMULATION_STEP_SECONDS=1/30;
export const MAX_SIMULATION_STEPS=6;
type RuntimeClockFrame={steps:number;seconds:number;remainderSeconds:number;droppedSeconds:number};
export class RuntimeClock {
 private remainder=0;
 private frames=0;
 private totalSteps=0;
 private discarded=0;
 private resets=0;
 private maxObservedSteps=0;
 constructor(readonly stepSeconds=SIMULATION_STEP_SECONDS,readonly maxSteps=MAX_SIMULATION_STEPS){
  if(!Number.isFinite(stepSeconds)||stepSeconds<=0||!Number.isInteger(maxSteps)||maxSteps<1)throw new Error("Invalid runtime clock budget");
 }
 advance(frameMs:number):RuntimeClockFrame {
  const elapsed=Number.isFinite(frameMs)?Math.max(0,frameMs)/1000:0;
  const available=this.remainder+elapsed;
  const whole=Math.floor(available/this.stepSeconds+1e-9);
  const steps=Math.min(this.maxSteps,Math.max(0,whole));
  const droppedSeconds=Math.max(0,(whole-steps)*this.stepSeconds);
  // Preserve only the fractional part; never store debt from excess
  // full steps. This prevents runaway catch-up after slow frames.
  this.remainder=Math.max(0,Math.min(this.stepSeconds,available-whole*this.stepSeconds));
  this.frames++;this.totalSteps+=steps;this.discarded+=droppedSeconds;
  this.maxObservedSteps=Math.max(this.maxObservedSteps,steps);
  return {steps,seconds:steps*this.stepSeconds,remainderSeconds:this.remainder,droppedSeconds};
 }
 // Background/foreground and explicit lifecycle discontinuities discard
 // fractional time as well. Do not treat hidden wall time as gameplay.
 reset(){this.remainder=0;this.resets++;}
 snapshot(){return {stepSeconds:this.stepSeconds,maxSteps:this.maxSteps,frames:this.frames,steps:this.totalSteps,
  simulatedSeconds:this.totalSteps*this.stepSeconds,droppedSeconds:this.discarded,resets:this.resets,
  remainderSeconds:this.remainder,maxObservedSteps:this.maxObservedSteps};}
}
