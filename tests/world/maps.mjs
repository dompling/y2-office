// Node 24, --experimental-transform-types. Substitute only bundler asset URLs.
import {registerHooks} from "node:module";
export function registerWorldImports(){
  return registerHooks({resolve(spec,ctx,next){
    if(/\.(glb\.gz|jpg|png|webp)$/.test(spec))
      return {shortCircuit:true,url:"data:text/javascript,export default "+encodeURIComponent(JSON.stringify(spec))};
    return next(spec.startsWith(".")&&!/\.[a-z]+$/.test(spec.split("/").at(-1))?spec+".ts":spec,ctx);
  }});
}
