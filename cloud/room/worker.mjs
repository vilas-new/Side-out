const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
const digest = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
class Fault extends Error { constructor(status,message){super(message);this.status=status;} }
function need(ok,message,status=400){if(!ok)throw new Fault(status,message);}
function label(value){need(typeof value==='string' && value.trim() && value.trim().length<=60,'Enter a name, up to 60 characters.');return value.trim();}
function amount(value,min,max){need(Number.isSafeInteger(value)&&value>=min&&value<=max,'Number outside allowed range.');return value;}
function visible(room,role){
    return {title:room.title,cap:room.cap,role,teams:room.teams.map(({name},id)=>({id,name})),
        players:room.players.filter(p=>role==='organiser'||p.team!==null).map(({id,name,state,team})=>({id,name,state:team!==null?'assigned':state,team}))};
}
function update(room,action,data,role){
    if(action==='register'){
        need(room.players.length<150,'Registration is full.');
        const name=label(data.name);
        need(!room.players.some(p=>p.name.toLowerCase()===name.toLowerCase()),'Name already registered. Add an initial if needed.');
        room.players.push({id:newKey(),name,state:'pending',team:null});return;
    }
    need(role==='organiser','Organiser access required.',403);
    const player=room.players.find(p=>p.id===data.player);
    if(action==='approve'||action==='reject'){
        need(player?.state==='pending','This registration changed.',409);
        if(action==='approve')player.state='approved';
        else room.players=room.players.filter(p=>p.id!==player.id);
    }else if(action==='assign'){
        need(player && (player.state==='approved'||player.team!==null),'Approve the player before assigning a team.',409);
        const team=data.team===null?null:amount(data.team,0,room.teams.length-1);
        need(team===null || room.players.filter(p=>p.id!==player.id&&p.team===team).length<room.cap,'Team is full.',409);
        player.team=team;player.state=team===null?'approved':'assigned';
    }else throw new Fault(400,'Unrecognised action.');
}
async function roleOf(room,token){
    if(!token)return 'guest';
    const key=await digest(token);
    if(key===room.organiser)return 'organiser';
    throw new Fault(403,'Invalid organiser credentials.');
}
export async function routeRooms(request,env){
    const url=new URL(request.url);
    const headers={'Content-Type':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Vary':'Origin'};
    const origin=request.headers.get('Origin');
    if(origin && (origin===url.origin || origin==='https://appassets.androidplatform.net' || origin===env.WEB_ORIGIN)){
        headers['Access-Control-Allow-Origin']=origin;
        headers['Access-Control-Allow-Headers']='Authorization,Content-Type,X-Player-Session';
        headers['Access-Control-Allow-Methods']='GET,POST,OPTIONS';
    }else if(origin){return new Response('Origin unavailable',{status:403});}
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
    const reply=(status,v)=>new Response(JSON.stringify(v),{status,headers});
    try {
        const match=/^\/rooms(?:\/([0-9a-f]{32}))?$/.exec(url.pathname);
        need(match,'Room not found.',404);
        let data={};
        if(request.method==='POST'){
            need(request.headers.get('Content-Type')?.includes('application/json'),'Expected JSON.',415);
            const raw=await request.text();need(raw.length<8000,'Request too large.',413);
            try{data=JSON.parse(raw);}catch{throw new Fault(400,'Invalid JSON.');}
            need(data&&typeof data==='object','Invalid request.');
        }
        const db=env.ROOM_DB;
        if(!match[1]&&request.method==='POST'){
            need(env.player,'Sign in to create a registration room.',403);
            const title=label(data.title), cap=amount(data.cap,1,12);
            need(Array.isArray(data.teams)&&data.teams.length>=2&&data.teams.length<=16,'Choose 2–16 teams.');
            const names=data.teams.map(label);
            need(new Set(names.map(s=>s.toLowerCase())).size===names.length,'Team names must differ.');
            const id=newKey(),organiser=newKey();
            const room={title,cap,players:[],organiser:await digest(organiser),teams:names.map(name=>({name}))};
            await db.prepare('INSERT INTO rooms VALUES(?,0,?)').bind(id,JSON.stringify(room)).run();
            return reply(201,{id,organiser});
        }
        need(match[1],'Room ID required.',404);
        need(request.method==='GET'||request.method==='POST','Unsupported method.',405);
        const token=(request.headers.get('Authorization')||'').replace(/^Bearer /,'');
        // Retry overlapping registrations and team assignments against the newest roster.
        for(let attempt=0;attempt<5;attempt++){
            const row=await db.prepare('SELECT revision,state FROM rooms WHERE id=?').bind(match[1]).first();
            need(row,'Room not found.',404);
            const room=JSON.parse(row.state),role=await roleOf(room,token);
            if(request.method==='GET')return reply(200,visible(room,role));
            update(room,data.action,data,role);
            const saved=await db.prepare('UPDATE rooms SET state=?, revision=revision+1 WHERE id=? AND revision=?').bind(JSON.stringify(room),match[1],row.revision).run();
            if(saved.meta.changes===1)return reply(200,visible(room,role));
        }
        throw new Fault(409,'Room is busy. Refresh and try again.');
    }catch(e){return reply(e.status||500,{error:e.status?e.message:'Room service unavailable.'});}
}

