import http from 'node:http';
import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve,extname,sep} from 'node:path';
import {networkInterfaces} from 'node:os';
import service from './worker.mjs';
import {database} from './local-db.mjs';
const root=fileURLToPath(new URL('../public/',import.meta.url)),state=process.env.SIDEOUT_DATA||fileURLToPath(new URL('../.local-club/',import.meta.url));
mkdirSync(state,{recursive:true});const codeFile=resolve(state,'publishing-code.txt');
if(!existsSync(codeFile))writeFileSync(codeFile,randomBytes(16).toString('hex'),{flag:'wx'});
const env={
 DB:database(resolve(state,'club.sqlite')),PUBLISH_CODE:readFileSync(codeFile,'utf8').trim(),
 MAIL_DEMO:process.env.MAIL_DEMO,MAIL_WEBHOOK_URL:process.env.MAIL_WEBHOOK_URL,MAIL_WEBHOOK_SECRET:process.env.MAIL_WEBHOOK_SECRET,
 TWILIO_ACCOUNT_SID:process.env.TWILIO_ACCOUNT_SID,
 TWILIO_AUTH_TOKEN:process.env.TWILIO_AUTH_TOKEN,
 TWILIO_VERIFY_SERVICE_SID:process.env.TWILIO_VERIFY_SERVICE_SID
};
const mime={'.js':'application/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.png':'image/png','.webmanifest':'application/manifest+json'};
http.createServer(async(req,res)=>{
 try{
 const url=new URL(req.url,'http://'+req.headers.host);
 if(/^\/(api\/|rooms(?:\/|$)|m\/)/.test(url.pathname)){
   const chunks=[];let size=0;
   for await(const chunk of req){size+=chunk.length;if(size>10000){res.writeHead(413);res.end();return;}chunks.push(chunk);}
   const request=new Request(url,{method:req.method,headers:{...req.headers,'cf-connecting-ip':req.socket.remoteAddress},...(chunks.length?{body:Buffer.concat(chunks)}:{})});
   const out=await service.fetch(request,env);const replyHeaders=Object.fromEntries(out.headers);
   if(req.headers.origin==='https://appassets.androidplatform.net' && req.method==='OPTIONS')replyHeaders['Access-Control-Allow-Private-Network']='true';
   res.writeHead(out.status,replyHeaders);res.end(Buffer.from(await out.arrayBuffer()));return;
 }
 const path=resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
 if(!path.startsWith(resolve(root)+sep)||!mime[extname(path)]||!existsSync(path)){res.writeHead(404);res.end();return;}
 res.writeHead(200,{'Content-Type':mime[extname(path)],'Cache-Control':'no-cache'});res.end(readFileSync(path));
 }catch(err){console.error(err.message);res.writeHead(500);res.end('Club server unavailable');}
}).listen(Number(process.env.SIDEOUT_PORT||8791),process.env.SIDEOUT_BIND||'0.0.0.0',()=>{
 for(const ips of Object.values(networkInterfaces()))for(const ip of ips||[])if(ip.family==='IPv4'&&!ip.internal)console.log('Phone URL  http://'+ip.address+':8791/');
 console.log('Organiser publishing code is in '+codeFile);
});
