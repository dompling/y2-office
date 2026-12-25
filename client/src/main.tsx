// Keep the first executable request lightweight and start the independent
// app/bootstrap and build metadata imports together. A shared tiny static
// dependency must not serialize the bootstrap behind another round trip.
const shell=document.getElementById("y2-startup");
function bootStage(stage:string,detail:string){
  if(!shell||shell.hidden)return;
  const s=shell.querySelector("[data-boot-stage]"),d=shell.querySelector("[data-boot-detail]");
  if(s)s.textContent=stage;if(d)d.textContent=detail;
}
if(shell)shell.dataset.bootStarted="true";
bootStage("正在加载应用","应用模块由浏览器读取，实时传输大小未知。");
const boot=import("./bootstrapApp");
if(shell){
  void Promise.all([import("../../server/src/buildTag"),import("../../server/src/buildIdentity.generated")]).then(([tag,identity])=>{
    const version=shell.querySelector("[data-boot-version]");if(version)version.textContent=`${tag.OFFICE_BUILD_TAG} · ${identity.OFFICE_BUILD_ID}`;
  },()=>{const version=shell.querySelector("[data-boot-version]");if(version)version.textContent="当前构建标识暂未读取";});
}
void boot.catch(err=>{bootStage("应用模块加载失败",err instanceof Error?err.message:String(err));});
