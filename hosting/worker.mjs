import {photos} from './photos.mjs';
import {webhook} from './whatsapp.mjs';
import {account, authenticatedPlayer} from './account.mjs';
import {social} from './social.mjs';
import {routeRooms} from '../cloud/room/worker.mjs';
const cors = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type, X-Publish-Code, X-Player-Session','Access-Control-Allow-Methods':'PUT, DELETE, OPTIONS','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
function response(status,message,headers={}){return new Response(message,{status,headers:{...cors,...headers}});}
function validate(x,player){
    const pair=(v,ok)=>Array.isArray(v)&&v.length===2&&v.every(ok);
    const score=v=>Number.isInteger(v)&&v>=0&&v<100000;
    if(!x || !Number.isSafeInteger(x.rev)||x.rev<1 || !pair(x.teams,n=>typeof n==='string' && n.trim().length>0 && n.length<=64) ||
        !pair(x.points,score)||!pair(x.wins,score)||typeof x.final!=='boolean'||!Number.isInteger(x.set)||x.set<0||x.set>5) return null;
    const t=x.tournament;
    const tournament=t && /^[a-f0-9]{32}$/.test(t.id) && typeof t.name==='string'?{id:t.id,name:t.name.slice(0,80)}:null;
    let video='';
    try {const u=new URL(x.video);if(u.protocol==='https:'&&['youtube.com','www.youtube.com','m.youtube.com','youtu.be'].includes(u.hostname))video=u.href.slice(0,500);}catch{}
    // Anonymous slot numbers only. Never return these rows in the public feed.
    const slots={};
    if(x.slots!==undefined){
        if(!x.slots||typeof x.slots!=='object'||Array.isArray(x.slots))return null;
        for(const [key,value] of Object.entries(x.slots)){
            if(!/^(?:[0-9]|1[0-9]|2[0-3])$/.test(key)||!value||!score(value.points)||!score(value.sets)||value.sets>5)return null;
            const row=slots[key]={points:value.points,sets:value.sets};
            if(value.attacks!=null){
                if(![value.attacks,value.blocks,value.aces,value.errors].every(score)||
                   value.attacks+value.blocks+value.aces!==value.points)return null;
                for(const k of ['attacks','blocks','aces','errors'])row[k]=value[k];
                if(x.final&&[0,1].includes(x.winner))row.won=x.winner===Math.floor(+key/12);
            }
        }
    }
    const scorer=player&&Number.isInteger(x.selfSlot)&&slots[x.selfSlot]?{id:player.id,slot:x.selfSlot}:null;
    const invited={};
    for(const [slot,id] of Object.entries(x.invited||{})){
        if(!Object.hasOwn(slots,slot)||typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id)||Object.hasOwn(invited,id))return null;
        if(scorer?.id!==id&&scorer?.slot!==+slot)invited[id]=+slot;
    }
    const source=typeof x.source==='string'&&/^[a-f0-9]{32}$/.test(x.source)?x.source:null;
    const umpire=typeof x.umpire==='string'&&/^[a-f0-9]{32}$/.test(x.umpire)&&
        !Object.hasOwn(invited,x.umpire)&&scorer?.id!==x.umpire?x.umpire:null;
    const playedFinal=x.final&&x.endedEarly!==true&&[0,1].includes(x.winner)&&x.wins[x.winner]>x.wins[1-x.winner];
    return {source,invited,scorer,slots,playedFinal,...(Object.hasOwn(x,'umpire')?{umpire}:{}),venue:typeof x.venue==="string"?x.venue.trim().slice(0,140):"",banner:x.banner===true,tournament,video,rev:x.rev,teams:x.teams,points:x.points,wins:x.wins,final:x.final,set:x.set};
}
const escapeHtml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function page(s,at,id){
    return `<!doctype html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">${s.final?'':'<meta http-equiv="refresh" content="15">'}<title>Sideout · Match score</title><style>body{background:#09111f;color:#f1f6ff;font:18px system-ui,sans-serif;max-width:620px;margin:8vh auto;padding:16px}a{color:#70e6cf}img{width:100%;border-radius:12px}header{font-weight:bold;letter-spacing:.12em}main{padding:24px;border-radius:18px;background:#1d4351;color:white;margin-top:18px}section{display:flex;justify-content:space-between;gap:20px;align-items:center;margin:12px 0}strong{font-size:3.5rem;color:#c6ee68}span{overflow-wrap:anywhere}footer{font-size:.85em}</style><header>SIDEOUT</header><main>${s.banner?`<img alt="Match banner" src="/api/photo/match/${id}">`:''}${s.venue?`<p>${escapeHtml(s.venue)}</p>`:''}<h1>${s.final?'Final score':`Set ${s.set}`}</h1>${s.teams.map((n,i)=>`<section><span>${escapeHtml(n)}<br>${s.wins[i]} sets won</span><strong>${s.points[i]}</strong></section>`).join('')}</main><p><a href="/?match=${id}">Follow match or check in as a player</a></p><footer>Last updated ${new Date(at).toISOString().slice(0,19).replace('T',' ')} UTC · <a href="">Refresh</a></footer></html>`;
}
const write=`INSERT INTO live_match(id,owner,rev,snapshot,changed,closed)
    SELECT ?1,?2,?3,?4,?5,?6 WHERE ?7=1 OR EXISTS(SELECT 1 FROM live_match WHERE id=?1 AND owner=?2)
    ON CONFLICT(id) DO UPDATE SET rev=excluded.rev,snapshot=excluded.snapshot,changed=excluded.changed,closed=excluded.closed
    WHERE owner=excluded.owner AND closed=0 AND (excluded.closed=1 OR excluded.rev>rev)`;
async function handle(req,env,ctx){
    const url=new URL(req.url);
    const photo=url.pathname.match(/^\/api\/photo\/(player|match)\/([a-f0-9]{32})$/);
    if(photo)return photos(req,env.DB,photo[1],photo[2]);
    if(url.pathname==='/api/whatsapp')return webhook(req,env);
    if(url.pathname.startsWith('/api/account/'))return account(req,{...env,defer:ctx?.waitUntil?.bind(ctx)});
    if(url.pathname.startsWith('/api/social/'))return social(req,env);
    if(url.pathname.startsWith('/rooms')){
        const player=await authenticatedPlayer(env.DB,req.headers.get('X-Player-Session'));
        return routeRooms(req,{...env,ROOM_DB:env.DB,player});
    }
    const route=url.pathname.match(/^\/(m|api\/m)\/([a-f0-9]{32})$/);
    if(!route)return response(404,'Unknown match link');
    const [,kind,id]=route;
    if(kind==='m'&&req.method==='GET'){
        const row=await env.DB.prepare('SELECT snapshot,changed FROM live_match WHERE id=? AND closed=0').bind(id).first();
        return row?response(200,page(JSON.parse(row.snapshot),row.changed,id),{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'"}):response(404,'This match link is unavailable.');
    }
    if(kind!=='api/m')return response(405,'Unsupported method');
    if(req.method==='OPTIONS')return response(204,null);
    if(!['PUT','DELETE'].includes(req.method))return response(405,'Unsupported method');
    const token=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('Authorization')||'');
    if(!token)return response(403,'Missing scorer key');
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token[1]));
    const owner=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
    const player=await authenticatedPlayer(env.DB,req.headers.get('X-Player-Session'));
    const allowed=(!!env.PUBLISH_CODE && req.headers.get('X-Publish-Code')===env.PUBLISH_CODE) || !!player;
    const closed=req.method==='DELETE';
    let snapshot=null, rev=0;
    if(!closed){
        const length=req.headers.get('Content-Length');
        if(Number(length)>8192)return response(413,'Invalid snapshot size');
        let item;
        try{const raw=await req.text();if(raw.length<=8192)item=validate(JSON.parse(raw),player);}catch{}
        if(!item)return response(400,'Invalid score');
        snapshot=JSON.stringify(item);rev=item.rev;
    }
    const result=await env.DB.prepare(write).bind(id,owner,rev,snapshot,Date.now(),Number(closed),Number(allowed)).run();
    if(result.meta.changes)return response(200,'Saved');
    const existing=await env.DB.prepare('SELECT owner,rev,closed,snapshot FROM live_match WHERE id=?').bind(id).first();
    if(existing?.owner!==owner)return response(403,'Check the organiser publishing code');
    if(existing.closed)return response(closed?200:410,'Link revoked');
    return existing.rev===rev && existing.snapshot===snapshot?response(200,'Already saved'):response(409,'Newer score already saved');
}
export default {fetch:handle};

