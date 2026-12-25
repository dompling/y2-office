import https from "node:https";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import {X509Certificate,createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
export function realHttpsTransport(){
 const entries=Object.entries(os.networkInterfaces()).flatMap(([name,addresses])=>
  (addresses??[]).filter(a=>!a.internal&&(a.family==="IPv4"||a.family===4)&&!/^127\./.test(a.address)&&a.address!=="0.0.0.0"&&!/^169\.254\./.test(a.address)).map(a=>({interface:name,address:a.address})));
 const iface=entries.find(a=>/^(eth|en)/.test(a.interface))??entries[0];
 assert.ok(iface,"No real non-loopback IPv4 network interface");
 const ip=iface.address,work=fs.mkdtempSync(path.join(os.tmpdir(),"y2-https-cert-"));
 const key=path.join(work,"key.pem"),cert=path.join(work,"cert.pem");
 execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-sha256","-nodes","-keyout",key,"-out",cert,"-days","1","-subj","/CN="+ip,"-addext","subjectAltName=IP:"+ip],{stdio:"ignore"});
 const certificate=fs.readFileSync(cert),privateKey=fs.readFileSync(key),spki=createHash("sha256").update(new X509Certificate(certificate).publicKey.export({type:"spki",format:"der"})).digest("base64");
 const records=[];
 let seq=0;
 function createServer(handler){
  const id=++seq;
  return https.createServer({key:privateKey,cert:certificate},(req,res)=>{
    const pathname=new URL(req.url,"https://"+ip);
    const originalWriteHead=res.writeHead;
    res.writeHead=function(code,reason,headers){
      const h=typeof reason==="object"&&reason?reason:headers;
      if(h&&!Array.isArray(h))for(const [k,v] of Object.entries(h))this.setHeader(k,v);
      return typeof reason==="string"?originalWriteHead.call(this,code,reason):originalWriteHead.call(this,code);
    };
    res.once("finish",()=>records.push({
      server:id,url:"https://"+req.headers.host+pathname.pathname+pathname.search,
      method:req.method,origin:req.headers.origin??null,status:res.statusCode,
      mime:String(res.getHeader("content-type")??""),cors:String(res.getHeader("access-control-allow-origin")??""),
      length:Number(res.getHeader("content-length")??0),remote:req.socket.remoteAddress,
      local:req.socket.localAddress,tls:req.socket.getProtocol(),authorized:!!req.socket.authorized
    }));
    handler(req,res);
  });
 }
 function origin(server){const a=server.address();assert.ok(a&&typeof a==="object"&&a.address===ip,"Server must bind actual IPv4");return "https://"+ip+":"+a.port;}
 const browserArgs=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage","--no-sandbox","--no-proxy-server","--ignore-certificate-errors-spki-list="+spki];
 function close(){fs.rmSync(work,{recursive:true,force:true});}
 return {ip,iface,spki,records,createServer,origin,browserArgs,close};
}
export function validRemoteHttps(url,ip){
 try{const u=new URL(url);return u.protocol==="https:"&&u.hostname===ip&&!!u.port&&!u.username&&!u.password;}catch{return false;}
}
