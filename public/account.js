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
  if (value) records[host()] = value; else delete records[host()];
  localStorage.setItem(recordsKey, JSON.stringify(records));
 }
 function finish(profile) {
  if (profile.token) remember(profile);
  localStorage.setItem(cardKey, JSON.stringify({name:profile.name || profile.handle,position:profile.position || ''}));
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
   if (!res.ok) throw Error(data.error || 'We could not complete that request. Please try again.');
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
  root.innerHTML = '<section class="entry"><div class="welcome-art" aria-hidden="true"><div class="volley-ball"><i></i><b></b></div><span class="net"></span></div><h1>'+title+'</h1><p>'+description+'</p>'+form+'<div class="entry-links">'+footer+'</div></section>';
  scrollTo(0,0);
 }
 async function start(mode='signup') {
  page='welcome'; screen='loading';
  const seq=++generation;
  if (!options && host()) {
   root.innerHTML='<section class="entry" role="status"><h1>Your player profile</h1><p>Opening sign-in…</p>'+link('device','Use a profile on this device')+'</section>';
   try { const result=await request('options',{}); if (typeof result.sms==='boolean') options=result; } catch {}
  }
  if (generation!==seq || page!=='welcome') return;
  draft.mode=mode;
  if (!options) { profile('device'); return; }
  phone(mode);
 }
 function phone(mode='signup') {
  draft.mode=mode; delete draft.ticket; delete draft.password;
  const sms=options.sms && (mode==='signup'||mode==='reset'), login=mode!=='signup';
  const fields='<form id="account-form"><label>Email<input type="email" name="phone" autocomplete="email" placeholder="you@gmail.com" maxlength="254" value="'+esc(draft.phone||'')+'" required></label>'+
   (sms?'':'<label>Password<input name="password" type="password" autocomplete="'+(login?'current-password':'new-password')+'" '+(login?'':'minlength="15"')+' maxlength="128" required></label>'+(login?'':'<p class="field-hint">Use at least 15 characters. A short phrase works well.</p>'))+
   errorSlot+'<button class="primary wide">'+(sms?'Send verification code':login?'Sign in':'Continue')+'</button></form>';
  let links=sms?link('password-login','Sign in with a password'):link(login?'signup':'login',login?'Create a new account':'Already registered? Sign in');
  if(options.sms&&!sms)links=link('reset','Forgot password?')+link('signup','Create a new account');
  links+=link('device','Use a profile on this device');
  show('phone',mode==='reset'?'Reset your password':sms?'Play with Sideout':login?'Welcome back':'Create your player account',sms?'Enter your email address to sign in or create your volleyball profile.':login?'Enter the email address and password for your player account.':'Start with your email address and a password. Your email stays private.',fields,links);
 }
 function code() {
  show('code','Check your email','Enter the six-digit code sent to '+esc(draft.phone)+'.','<form id="code-form"><label>Verification code<input inputmode="numeric" autocomplete="one-time-code" name="code" maxlength="6" minlength="6" pattern="[0-9]{6}" required></label>'+errorSlot+'<button class="primary wide">Verify email</button></form>',link('phone','Change email')+link('resend','Resend code'));
 }
 function legacy() {
  show('legacy','Confirm your password','Enter your existing password to link this verified email to your player profile.','<form id="legacy-form"><label>Password<input type="password" name="password" autocomplete="current-password" required maxlength="128"></label>'+errorSlot+'<button class="primary wide">Sign in</button></form>',link('phone','Back to email address'));
 }
 function profile(kind) {
  draft.kind=kind; const device=kind==='device', prev=card()||{};
  show('profile','Your player profile',device?'Keep your profile, teams and scorecards on this device.':'Choose the name your teammates will see on your player profile.','<form id="identity-form"><label>Your name<input name="name" autocomplete="name" maxlength="60" required placeholder="Name on the scorecard" value="'+esc(draft.name||prev.name||'')+'"></label><label>Playing position <span class="optional">(optional)</span><select name="position"><option value="">Choose later</option>'+choice(draft.position||prev.position)+'</select></label>'+
  (kind==='sms'?'<label>Create password (15+ characters)<input name="password" type="password" autocomplete="new-password" minlength="15" maxlength="128" required></label>':'')+(device?'':'<label class="check"><input name="adult" type="checkbox" required> I am 18 or older and want a public player profile.</label>')+errorSlot+'<button class="primary wide">'+(device?'Save on this device':'Create player profile')+'</button></form>',
  options?link('phone',device?'Use a email account':'Back to email address'):host()?link('retry','Try online sign-in again'):'');
 }
 function showError(form,msg) { const el=form.querySelector('[role=alert]'); if(el){el.textContent=msg;el.hidden=false;} }
 function me() {
  const p=card(), a=session(); if(!p){start();return;} page='me';
  const s=window.SideoutMyStats?.() || {matches:0,points:0,sets:0};
  root.innerHTML='<section class="player-top"><div class="avatar-large">'+esc(p.name.slice(0,1).toUpperCase())+'</div><div><h1>'+esc(p.name)+'</h1><p>'+esc(p.position||'Volleyball player')+' &middot; '+(a?'@'+esc(a.handle):'On this device')+'</p></div></section><div class="stats-strip">'+[['Matches',s.matches],['Points',s.points],['Sets',s.sets]].map(([l,n])=>'<div><b>'+n+'</b><span>'+l+'</span></div>').join('')+'</div><section class="card"><h2>Player details</h2><form id="edit-card"><label>Name<input name="name" required maxlength="60" value="'+esc(p.name)+'"></label><label>Playing position<select name="position"><option value="">Choose later</option>'+choice(p.position)+'</select></label>'+errorSlot+'<button>Save changes</button></form></section><div class="action-list"><button data-ui="directory">Player stats &amp; comparisons</button><button data-ui="export">Export match results</button>'+(a?'<button data-entry="logout">Sign out</button><button data-entry="delete">Delete online profile</button>':host()?'<button data-ui="connect">Connect a email account</button>':'')+'</div>';scrollTo(0,0);
 }
  function newPassword() {
  show('reset','Set a new password','Use at least 15 characters. A short phrase works well.','<form id="reset-form"><label>New password<input type="password" name="password" autocomplete="new-password" minlength="15" maxlength="128" required></label>'+errorSlot+'<button class="primary wide">Save and sign in</button></form>');
 }
 document.addEventListener('submit',async e=>{
  const form=e.target;
  if(!['account-form','code-form','reset-form','legacy-form','identity-form','edit-card'].includes(form.id))return;
  e.preventDefault();
  const f=new FormData(form),submit=form.querySelector('button'),seq=generation; if(submit.disabled)return;
  const currentScreen=()=>seq===generation && form.isConnected; submit.disabled=true;
  try{
   if(form.id==='account-form'){
    draft.phone=f.get('phone').trim().toLowerCase();
    if(options.sms && (draft.mode==='signup'||draft.mode==='reset')){await request('send-code',{phone:draft.phone});if(currentScreen())code();return;}
    if(draft.mode==='signup'){draft.password=f.get('password');profile('password');return;}
    const account=await request('login',{phone:draft.phone,password:f.get('password')});if(currentScreen())finish(account);return;
   }
   if(form.id==='code-form'){
    const result=await request('verify-code',{phone:draft.phone,code:f.get('code'),purpose:draft.mode});if(!currentScreen())return;
    if(result.reset){draft.ticket=result.registrationToken;newPassword();return;}
    if(result.token){finish(result);return;}draft.ticket=result.registrationToken;
    if(result.passwordRequired)legacy();else profile('sms');return;
   }
   if(form.id==='reset-form'){
    const result=await request('reset',{registrationToken:draft.ticket,password:f.get('password')});if(currentScreen())finish(result);return;
   }
   if(form.id==='legacy-form'){
    const result=await request('login',{phone:draft.phone,password:f.get('password'),registrationToken:draft.ticket});if(currentScreen())finish(result);return;
   }
   const p={name:f.get('name').trim(),position:f.get('position')};
   if(!p.name)throw Error('Enter the name you use on court.');
   if(form.id==='edit-card'){
    if(session()){const result=await request('profile',p,session().token);remember({...session(),...result});}
    localStorage.setItem(cardKey,JSON.stringify(p));if(currentScreen()){me();notice('Profile updated.');}return;
   }
   if(draft.kind==='device'){pending=null;finish(p);return;}
   Object.assign(draft,p);
   const data={...p,adult:f.get('adult')==='on',...(draft.kind==='sms'?{registrationToken:draft.ticket,password:f.get('password')}:{phone:draft.phone,password:draft.password})};
   const result=await request(draft.kind==='sms'?'complete':'signup',data,session()?.token);if(currentScreen())finish(result);
  }catch(err){if(currentScreen())showError(form,err.message);}finally{submit.disabled=false;}
 });
 document.addEventListener('click',async e=>{
  const button=e.target.closest('[data-entry]'), a=button?.dataset.entry;
  if(!a){if(e.target.closest('[data-ui=connect]'))open();return;}
  if(['login','signup','password-login','reset'].includes(a)){phone(a);return;}
  if(a==='retry'){start();return;}
  if(a==='phone'){phone(draft.mode);return;}
  if(a==='device'){delete draft.password;delete draft.ticket;profile('device');return;}
  if(a==='resend'){
   button.disabled=true;try{await request('send-code',{phone:draft.phone});if(button.isConnected)notice('Another code was sent.');}catch(err){if(button.isConnected)showError(document.querySelector('#code-form'),err.message);}finally{button.disabled=false;}return;
  }
  if(!['logout','delete'].includes(a)||!session()||!confirm(a==='delete'?'Permanently delete your online player profile and follows?':'Sign out on this device?'))return;
  try{
   if(a==='logout')await request('logout',{},session().token);
   else {const res=await fetch(host()+'/api/social/delete',{method:'POST',headers:{Authorization:'Bearer '+session().token,'Content-Type':'application/json'},body:'{}'});if(!res.ok)throw Error('Could not delete the profile.');}
   remember(null);localStorage.removeItem(cardKey);draft={};pending=null;start();
  }catch(err){notice(err.message);}
 });
 function open(next) {
  const prev=page;
  pending=typeof next==='function'?next:prev==='game'&&current()?()=>{page='game';render();}:prev==='room'?()=>SideoutRoom.open():prev==='social'?()=>SideoutSocial.open():null;
  draft={};start();
 }
 window.SideoutAccount={host,session,card,identity:start,me,open};
})();
