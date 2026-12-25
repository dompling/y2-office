import fs from "node:fs";
import path from "node:path";
import {realHttpsTransport} from "./tls-transport.mjs";
export async function fixtureTransport(root){
 const local=process.env.FREE_LOCAL==="1",tls=local?null:realHttpsTransport();
 const mime={".html":"text/html",".js":"text/javascript",".css":"text/css",".gz":"application/octet-stream",".png":"image/png",".jpg":"image/jpeg",".webp":"image/webp"};
 const fileFor=(href)=>{let u=new URL(href),f=path.resolve(root,"."+decodeURIComponent(u.pathname==="/"?"/index.html":u.pathname));return f.startsWith(root+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?f:null};
 let server,url="https://fixture.test";
 if(tls){server=tls.createServer((req,res)=>{let f=fileFor(new URL(req.url,"https://"+tls.ip).href);if(!f){res.writeHead(404);res.end();return}res.writeHead(200,{"Content-Type":mime[path.extname(f)]??"application/octet-stream","Content-Length":fs.statSync(f).size,"Cache-Control":"no-store"});fs.createReadStream(f).pipe(res)});await new Promise(r=>server.listen(0,tls.ip,r));url=tls.origin(server)}
 return {url,args:tls?.browserArgs??["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"],kind:local?"DevTools route fixture (real browser)":"real nonloopback TLS",records:tls?.records,
 async route(ctx){if(local)await ctx.route(url+"/**",async r=>{const f=fileFor(r.request().url());if(!f)return r.fulfill({status:404});return r.fulfill({path:f,contentType:mime[path.extname(f)]??"application/octet-stream"})});else await ctx.route("**/*",r=>r.request().url().startsWith(url+"/")||r.request().url().startsWith("data:")||r.request().url().startsWith("blob:")?r.continue():r.abort())},
 async close(){if(server)await new Promise(r=>server.close(r));tls?.close()}};
}
