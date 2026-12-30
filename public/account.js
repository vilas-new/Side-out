(function () {
 const recordsKey = 'sideout.social.v1', cardKey = 'sideout.personal-card.v1';
 const positions = ['Setter','Outside hitter','Opposite','Middle blocker','Libero','All-rounder'];
 const host = () => window.SideoutService?.base() || '';
 const read = (key, fallback) => JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));
 const session = () => read(recordsKey, {})[host()] || null;
 const card = () => read(cardKey, null) || (session() ? {name: session().name || session().handle, position: session().position || ''} : null);
 let pending = null, options = null, draft = {}, screen = '', generation = 0;
 function remember(value) {
  const records = read(recordsKey, {});
  if (value) {const {photo,...account}=value;records[host()] = account;} else delete records[host()];
  localStorage.setItem(recordsKey, JSON.stringify(records));
 }
 function finish(profile) {
  if (profile.token) {remember(profile);window.SideoutLive?.retryDraws();}
  localStorage.setItem(cardKey, JSON.stringify({photo:profile.photo||'',name:profile.name || profile.handle,position:profile.position || ''}));
  const next = pending;
  pending = null; draft = {}; ++generation;
  if (next) next(); else window.sideoutHome();
 }
 async function stretch(password, phone) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name:'PBKDF2', hash:'SHA-256', salt:enc.encode('sideout:'+phone), iterations:600000}, key, 256);
  return Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2,'0')).join('');
 }
 async function request(action, body, bearer) {
  if (!host()) throw Error('Online accounts are unavailable here. You can still create a profile on this device.');
  if (body.password && crypto.subtle) body = {...body, password: await stretch(body.password, body.phone||draft.phone)};
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
   const res = await fetch(host()+'/api/account/'+action,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json', ...(bearer ? {Authorization:'Bearer '+bearer} : {})},body:JSON.stringify(body),signal:controller.signal});
   const data = await res.json();
   if (!res.ok) throw Object.assign(Error(data.error || 'Please try again.'),{status:res.status});
   return data;
  } catch (err) {
   if (err.name === 'AbortError' || err instanceof TypeError || err instanceof SyntaxError) throw Error('Could not connect. Check your connection and try again.');
   throw err;
  } finally { clearTimeout(timeout); }
 }
 function choice(selected) {
  return positions.map(s => '<option '+(s===selected?'selected':'')+'>'+esc(s)+'</option>').join('');
 }
 function link(action,label) { return '<button type="button" class="text-link" data-entry="'+action+'">'+label+'</button>'; }
 const errorSlot = '<p role="alert" class="form-error" hidden></p>';
 function show(id, title, description, form, footer='') {
  ++generation; page='welcome'; screen=id;
  root.innerHTML = '<section class="entry"><div class="welcome-art" aria-hidden="true"><div class="volley-ball"><i></i><b></b></div><span class="net"></span></div><h1>'+title+'</h1><p>'+description+'</p>'+form+'<div class="entry-links">'+(pending?link('cancel','Return without signing in'):'')+footer+'</div></section>';
  scrollTo(0,0);
 }
 async function start(){
  ++generation;page='welcome';
  if(!host()){profile('device');return;}
  show('loading','Sideout','Checking sign-in options…','',pending?'':link('device','Play offline'));
  const active=generation;
  try{options=await request('options',{});}catch{options=null;}
  if(active!==generation||page!=='welcome')return;
  show('welcome','Ready to play?',options?.whatsapp?'Verify once with WhatsApp. Stay signed in on this phone.':'WhatsApp sign-in is unavailable. You can still score on this device.',
   (options?.whatsapp?'<button class="primary wide" data-entry="wa">Continue with WhatsApp</button>':'')+
   (pending?'':'<button class="wide" data-entry="device">Play offline</button>')+errorSlot,
   (options?'':link('retry','Retry connection'))+link('login','Existing account sign-in'));
 }
 function legacy(){
  show('login','Welcome back','For existing password accounts only.',
   '<form id="account-form"><label>Email<input name="phone" type="email" autocomplete="email" required></label><label>Password<input name="password" type="password" autocomplete="current-password" required></label>'+errorSlot+'<button class="primary wide">Sign in</button></form>',link('forgot','Forgot password?')+link('retry','Back'));
 }
 function reset(sent=false){
  const title=sent?'Enter recovery code':'Reset password';
  const message=sent?'If your account exists, check your email for an 8-digit code. It expires in 10 minutes.':'For existing email accounts only.';
  show('reset',title,options?.recovery?message:'Email recovery has not been enabled by the organiser.',options?.recovery?
   '<form id="reset-form"><label>Email<input name="phone" type="email" required '+(sent?'readonly':'')+' value="'+esc(draft.phone||'')+'"></label>'+
   (sent?'<label>Code<input name="code" required pattern="[0-9]{8}" inputmode="numeric" autocomplete="one-time-code"></label><label>New password<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label>':'')+
   errorSlot+'<button class="primary wide">'+(sent?'Reset password':'Send code')+'</button></form>':'',link('login','Back to sign-in'));
 }
 async function whatsapp(button){
  button.disabled=true;
  try{
   const data=await request('wa-start',{});
   if(!button.isConnected||!/^https:\/\/wa\.me\/\d+\?text=/.test(data.url))return;
   show('wa','Verify your number','Tap below, send the prefilled message unchanged and return here. Only send messages you started on this phone.',
    '<a class="link primary wide" href="'+esc(data.url)+'" target="'+(onPhone?'_self':'_blank')+'" rel="noopener noreferrer">Open WhatsApp</a><p id="waiting" role="status">Waiting for your message…</p>',link('retry','Cancel or restart'));
   const seq=generation,until=Date.now()+300000;
   const poll=async()=>{
    const status=document.querySelector('#waiting');
    if(generation!==seq||!status)return;
    if(Date.now()>until){status.textContent='Sign-in expired. Restart to try again.';return;}
    if(!document.hidden)try{
     const result=await request('wa-check',{proof:data.proof});
     if(generation!==seq||!status.isConnected)return;
     if(result.token){finish(result);return;}
     if(result.registrationToken){draft.ticket=result.registrationToken;profile('wa');return;}
     status.textContent='Waiting for your message…';
    }catch(err){status.textContent=err.message;if(err.status===401)return;}
    setTimeout(poll,3000);
   };
   setTimeout(poll,1800);
  }catch(err){button.disabled=false;showError(root,err.message);}
 }
 function profile(kind) {
  draft.kind=kind; const device=kind==='device', prev=card()||{};
  show('profile','Your player profile',device?'Keep your profile, teams and scorecards on this device.':'Choose the name your teammates will see on your player profile.','<form id="identity-form"><label>Your name<input name="name" autocomplete="name" maxlength="60" required placeholder="Name on the scorecard" value="'+esc(draft.name||prev.name||'')+'"></label><label>Playing position <span class="optional">(optional)</span><select name="position"><option value="">Choose later</option>'+choice(draft.position||prev.position)+'</select></label>'+
  SideoutMedia.picker('photo',device?prev.photo:'')+(device?'':'<label class="check"><input name="adult" type="checkbox" required> I am 18 or older and want a public player profile.</label>')+errorSlot+'<button class="primary wide">'+(device?'Save on this device':'Create player profile')+'</button></form>',host()?link('retry','Back to sign-in'):'');
 }
 function showError(form,msg) { const el=form.querySelector('[role=alert]'); if(el){el.textContent=msg;el.hidden=false;} }
 function me() {
  const p=card(), a=session(); if(!p){start();return;} page='me';
  const s=window.SideoutMyStats?.() || {matches:0,points:0,sets:0};
  root.innerHTML='<section class="player-top"><div class="avatar-large">'+(SideoutMedia.safe(p.photo)?'<img class="portrait" alt="Profile" src="'+esc(p.photo)+'">':esc(p.name[0].toUpperCase()))+'</div><div><h1>'+esc(p.name)+'</h1><p>'+esc(p.position||'Volleyball player')+' &middot; '+(a?'@'+esc(a.handle):'On this device')+'</p></div></section><div class="stats-strip">'+[['Matches',s.matches],['Points',s.points],['Sets',s.sets]].map(([l,n])=>'<div><b>'+n+'</b><span>'+l+'</span></div>').join('')+'</div><section class="card"><h2>Player details</h2><form id="edit-card">'+SideoutMedia.picker('photo',p.photo)+'<label>Name<input name="name" required maxlength="60" value="'+esc(p.name)+'"></label><label>Playing position<select name="position"><option value="">Choose later</option>'+choice(p.position)+'</select></label>'+errorSlot+'<button>Save changes</button></form></section><div class="action-list"><button data-ui="directory">Player stats &amp; comparisons</button><button data-ui="export">Export match results</button>'+(a?'<button data-entry="logout">Sign out</button><button data-entry="delete">Delete online profile</button>':host()?'<button data-ui="connect">Connect an account</button>':'')+'</div>';scrollTo(0,0);
  if(!a&&host())root.querySelector('.stats-strip').insertAdjacentHTML('afterend','<button type="button" class="wide" data-ui="connect">Sign in to register or rate an umpire</button>');
  if(a){
   const stats=root.querySelector('.stats-strip'),note=document.createElement('p');
   note.className='tag';note.textContent='Checking confirmed matches…';stats.after(note);
   const updateCareer=SideoutPlayers.me(note,a.id);SideoutUmpires.me(note);
   const api=window.SideoutSocial.privateRequest;
   const load=async()=>{
    if(!stats.isConnected||a.id!==session()?.id)return;
    try{
     const data=await api('stats');
     if(!stats.isConnected||a.id!==session()?.id)return;
     const total=SideoutMyStats(data.matches);
     stats.querySelectorAll('b').forEach((el,i)=>el.textContent=[total.matches,total.points,total.sets][i]);
     note.textContent='Local and confirmed matches, including live scores. A set counts after one rally on court.';
     await updateCareer(data.matches);
    }catch{note.textContent='Could not refresh confirmed matches.';updateCareer(null);}
    if(stats.isConnected)setTimeout(load,15000);
   };
   load();
   api('lookup').then(data=>{
    if(!stats.isConnected||!data.available)return;
    const label=document.createElement('label');label.className='check';
    label.innerHTML='<input type="checkbox" id="show-phone"> Allow signed-in players to find me by my full WhatsApp number';
    const box=label.firstChild;box.checked=data.enabled;
    box.onchange=async()=>{
     box.disabled=true;
     try{await api('lookup',{enabled:box.checked});notice('Search preference saved.');}
     catch(err){box.checked=!box.checked;notice(err.message);}finally{box.disabled=false;}
    };
    note.after(label);
   }).catch(()=>{});
  }

 }
 document.addEventListener('submit',async e=>{
  const form=e.target;
  if(!['account-form','identity-form','edit-card','reset-form'].includes(form.id))return;
  e.preventDefault();
  const f=new FormData(form),submit=form.querySelector('button.primary,button:not([type])'),seq=generation; if(submit.disabled)return;
  const currentScreen=()=>seq===generation && form.isConnected; submit.disabled=true;
  try{
   if(form.id==='reset-form'){
    draft.phone=f.get('phone').trim().toLowerCase();
    if(f.has('code')){
     if(!crypto.subtle)throw Error('Use HTTPS for password recovery.');
     await request('reset',{phone:draft.phone,code:f.get('code'),password:f.get('password')});
     if(currentScreen()){legacy();notice('Password changed. Sign in again.');}
    }else{
     await request('forgot',{phone:draft.phone});
     if(currentScreen())reset(true);
    }
    return;
   }
   if(form.id==='account-form'){
    draft.phone=f.get('phone').trim().toLowerCase();
    const account=await request('login',{phone:draft.phone,password:f.get('password')});if(currentScreen())finish(account);return;
   }
   const p={name:f.get('name').trim(),position:f.get('position'),photo:f.get('photo')||''};
   if(!p.name)throw Error('Enter the name you use on court.');
   if(form.id==='edit-card'){
    const a=session();
    if(a){
     const result=await request('profile',{name:p.name,position:p.position},a.token);
     if(p.photo!==(card()?.photo||''))await SideoutMedia.upload('player',a.id,a.token,p.photo);
     if(!currentScreen()||a.token!==session()?.token)return;
     remember({...a,...result,photo:p.photo});
    }
    localStorage.setItem(cardKey,JSON.stringify(p));if(currentScreen()){me();notice('Profile updated.');}return;
   }
   if(draft.kind==='device'){pending=null;finish(p);return;}
   const result=await request('complete',{name:p.name,position:p.position,adult:f.get('adult')==='on',registrationToken:draft.ticket});
   if(!currentScreen())return;
   if(p.photo)try{await SideoutMedia.upload('player',result.id,result.token,p.photo);result.photo=p.photo;}catch{notice('Profile created. Retry your photo in Me.');}
   if(currentScreen())finish(result);
  }catch(err){if(currentScreen())showError(form,err.message);}finally{submit.disabled=false;}
 });
 document.addEventListener('click',async e=>{
  const button=e.target.closest('[data-entry]'), a=button?.dataset.entry;
  if(!a){if(e.target.closest('[data-ui=connect]'))open();return;}
  if(a==='cancel'){cancel();return;}
  if(a==='forgot'){draft.phone=root.querySelector('[name=phone]')?.value||'';reset();return;}
  if(a==='login'){legacy();return;}
  if(a==='wa'){whatsapp(button);return;}
  if(a==='retry'){start();return;}
  if(a==='device'){draft={};profile('device');return;}
  if(!['logout','delete'].includes(a)||!session()||!confirm(a==='delete'?'Permanently delete your online profile, saved finals, backup, umpiring records, ratings and follows?':'Sign out on this device?'))return;
  try{
   if(a==='logout')await request('logout',{},session().token);
   else {const res=await fetch(host()+'/api/social/delete',{method:'POST',headers:{Authorization:'Bearer '+session().token,'Content-Type':'application/json'},body:'{}'});if(!res.ok)throw Error('Could not delete the profile.');}
   remember(null);localStorage.removeItem(cardKey);draft={};pending=null;start();
  }catch(err){notice(err.message);}
 });
 function cancel(){
  if(!pending){
   if(screen==='welcome'||screen==='loading'||!host())return false;
   draft={};start();return true;
  }
  const back=pending;pending=null;draft={};++generation;back();return true;
 }
 function open(next) {
  if(page==='welcome')return;
  const prev=page,tid=root.querySelector('[data-tid]')?.dataset.tid,top=scrollY;
  const share=root.querySelector('[data-live]')?.open;
  const resume=typeof next==='function'?next:prev==='game'&&current()?()=>{
    page='game';render();const panel=root.querySelector('[data-live]');if(panel)panel.open=!!share;
   }:prev==='room'?()=>SideoutRoom.resume():prev==='social'?()=>SideoutSocial.resume():
   prev==='tournament'?()=>SideoutTournament.open(tid):prev==='me'?me:window.sideoutHome;
  pending=()=>{resume();scrollTo(0,top);};
  draft={};start();
 }
 async function resume(){
  const a=session();if(!a?.token)return;
  try{await request('resume',{},a.token);}
  catch(err){
   if(err.status===401&&session()?.token===a.token){
    remember(null);notice('Session expired. Connect again from your profile.');
    if(page==='me')me();
   }
  }
 }
 window.addEventListener('online',resume);
 window.SideoutAccount={cancel,canReturn:()=>!!pending,resume,host,session,card,identity:start,me,open};
})();
