// Public browser fixture only. Muse's actionFields macro is compiled by the
// private SDK; isolated local UI tests need the generated archive input metadata.
// The Poly panel is never opened by these tests; its shape is provided only
// so importing the existing Library doesn't depend on the SDK.
module.exports={name:"offline-world-fields",setup(build){
  build.onResolve({filter:/^@hatch\/space-sdk\/fields$/},()=>({path:"fields",namespace:"world-fields-fixture"}));
  build.onLoad({filter:/.*/,namespace:"world-fields-fixture"},()=>({loader:"js",
    contents:"export function actionFields(){return {readPrivateBlueprint:{version:{min:0,step:1}},searchPolyFurniture:{keyword:{}}}}"}));
}};
