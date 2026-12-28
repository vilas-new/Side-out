"""Run once from the repo root:  python3 apply_changes.py
All edits are checked first; if any target is missing, no file is changed."""
import re
import sys
from pathlib import Path

files, errors = {}, []

def load(f):
    if f not in files:
        files[f] = Path(f).read_text(encoding="utf-8")
    return files[f]

def sub(f, old, new):
    text = load(f)
    if text.count(old) != 1:
        errors.append(f"{f}: expected one match for {old[:60]!r}, found {text.count(old)}")
    else:
        files[f] = text.replace(old, new)

def line(f, start, new):
    hits = [l for l in load(f).split("\n") if l.lstrip().startswith(start)]
    if len(hits) != 1:
        errors.append(f"{f}: expected one line starting {start!r}, found {len(hits)}")
    else:
        files[f] = files[f].replace(hits[0], new)

if "email_code" in load("hosting/sms.mjs"):
    sys.exit("Already applied.")

# ---------- 1. Private player search ----------
line("hosting/social.mjs", "const players=", r'''   const phone=q.trim(); // email address is stored in the phone column
   const cols="SELECT p.id,p.handle,COALESCE(a.name,p.handle) AS name FROM player p LEFT JOIN phone_account a ON a.player_id=p.id ";
   const players=!person||mode!=='players'?[]:!q.trim()
    ?(await query(cols+"WHERE p.id IN (SELECT target FROM follows WHERE user=? AND kind='player') ORDER BY name LIMIT 100",user).all()).results
    :q.trim().length<3?[]:(await query(cols+"WHERE p.id!=?3 AND (a.phone=?2 OR instr(p.handle,?1)>0 OR instr(lower(a.name),?1)>0) ORDER BY name LIMIT 20",q.trim(),phone,user).all()).results;''')
line("public/social.js", 'html=`<section class="card"><h2>Find players', r'''  html=`<section class="card"><h2>Find players</h2><form id="find-players"><label>Name or email<input name="handle" value="${esc(query)}"></label><button class="primary">Search</button></form><h3>${query?'Results':'Following'}</h3>${s.players.map(p=>`<div class="row"><div class="player-name"><b>${esc(p.name)}</b><small>@${esc(p.handle)}</small></div>${followButton(s,'player',p.id)}</div>`).join('')||`<p>${!s.me?'Sign in to search for players.':query?'No player found. Try 3 or more letters, or the full email address.':'Search for people you know to follow them.'}</p>`}</section>`;''')

# ---------- 2. OTP sign-up and forgot password ----------
A = "hosting/account.mjs"
sub(A, "'verify-code','complete',", "'verify-code','reset','complete',")
sub(A, "if(row?.verified){", """if(data.purpose==='reset'){
  if(!row)return reply({error:'No account uses this number.'},404);
  const resetToken=randomKey();
  await query(db,'INSERT INTO phone_verification(digest,phone,existing_player,expires) VALUES(?,?,?,?)',sha(resetToken),phone,row.id,time+300).run();
  return reply({registrationToken:resetToken,reset:true});
 }
 if(row?.verified){""")
sub(A, " if(action==='send-code'||", """ const badPassword=v=>typeof v!=='string'||v.length<15||v.length>128;
 if(action==='reset'){
  if(badPassword(data.password))return reply({error:'Use a password of at least 15 characters.'},400);
  if(!validKey(data.registrationToken))return expired();
  const proof=await query(db,'DELETE FROM phone_verification WHERE digest=? AND existing_player IS NOT NULL AND expires>? RETURNING existing_player',sha(data.registrationToken),now()).first();
  if(!proof)return expired();
  const id=proof.existing_player,salt=randomBytes(16).toString('hex');
  await query(db,'UPDATE phone_account SET salt=?,password_scrypt_v1=? WHERE player_id=?',salt,(await derive(data.password,salt)).toString('hex'),id).run();
  await query(db,'INSERT OR IGNORE INTO verified_password_player(player_id) VALUES(?)',id).run();
  await query(db,'DELETE FROM player_session WHERE player_id=?',id).run();
  return reply(await session(db,await query(db,`SELECT ${fields} FROM player p JOIN phone_account a ON a.player_id=p.id WHERE p.id=?`,id).first()));
 }
 if(action==='send-code'||""")
sub(A, "  const previous=key?await authenticatedPlayer(db,key):null;\n  if(key&&!previous)return reply({error:'Sign in again",
       "  if(data.password!==undefined&&badPassword(data.password))return reply({error:'Use a password of at least 15 characters.'},400);\n  const previous=key?await authenticatedPlayer(db,key):null;\n  if(key&&!previous)return reply({error:'Sign in again")
sub(A, "return createAccount(db,proof.phone,name,position,previous);", """const made=await createAccount(db,proof.phone,name,position,previous,data.password);
  if(data.password&&made.status===201)await query(db,'INSERT OR IGNORE INTO verified_password_player(player_id) SELECT player_id FROM phone_account WHERE phone=?',proof.phone).run();
  return made;""")
C = "public/account.js"
sub(C, "const sms=options.sms && mode!=='password-login'", "const sms=options.sms && (mode==='signup'||mode==='reset')")
sub(C, "if (options.sms && mode==='password-login') links=link('signup','Use an SMS code');",
       "if(options.sms&&!sms)links=link('reset','Forgot password?')+link('signup','Create a new account');")
sub(C, "show('phone',sms?", "show('phone',mode==='reset'?'Reset your password':sms?")
sub(C, "if(options.sms && draft.mode!=='password-login'){", "if(options.sms && (draft.mode==='signup'||draft.mode==='reset')){")
sub(C, "code:f.get('code')}", "code:f.get('code'),purpose:draft.mode}")
sub(C, "if(result.token){finish(result);return;}", "if(result.reset){draft.ticket=result.registrationToken;newPassword();return;}\n    if(result.token){finish(result);return;}")
line(C, "document.addEventListener('submit'", """  function newPassword() {
  show('reset','Set a new password','Use at least 15 characters. A short phrase works well.','<form id="reset-form"><label>New password<input type="password" name="password" autocomplete="new-password" minlength="15" maxlength="128" required></label>'+errorSlot+'<button class="primary wide">Save and sign in</button></form>');
 }
 document.addEventListener('submit',async e=>{""")
sub(C, "(device?'':'<label class=\"check\">", """(kind==='sms'?'<label>Create password (15+ characters)<input name="password" type="password" autocomplete="new-password" minlength="15" maxlength="128" required></label>':'')+(device?'':'<label class="check">""")
sub(C, "{registrationToken:draft.ticket}:", "{registrationToken:draft.ticket,password:f.get('password')}:")
sub(C, "'account-form','code-form',", "'account-form','code-form','reset-form',")
sub(C, "if(form.id==='legacy-form'){", """if(form.id==='reset-form'){
    const result=await request('reset',{registrationToken:draft.ticket,password:f.get('password')});if(currentScreen())finish(result);return;
   }
   if(form.id==='legacy-form'){""")
sub(C, "['login','signup','password-login']", "['login','signup','password-login','reset']")

# ---------- Email OTP ----------
def swap(f, old, new):
    files[f] = load(f).replace(old, new)

def resub(f, pattern, new):
    files[f], n = re.subn(pattern, lambda m: new, load(f), flags=re.S)
    if n != 1:
        errors.append(f"{f}: expected one match for pattern {pattern[:50]!r}, found {n}")

files["hosting/sms.mjs"] = """// Email one-time codes. File name kept so existing imports still work.
import {createHash,randomInt} from 'node:crypto';
const sha=v=>createHash('sha256').update(v).digest('hex');
export const smsConfigured=env=>Boolean(env.MAIL_DEMO||(env.MAIL_WEBHOOK_URL&&env.MAIL_WEBHOOK_SECRET));
export async function verifySms(env,email,code){
 const time=Math.floor(Date.now()/1000);
 if(code!==undefined){
  const row=await env.DB.prepare('DELETE FROM email_code WHERE email=? AND digest=? AND expires>? RETURNING email').bind(email,sha(email+code),time).first();
  return row?'ok':'invalid';
 }
 const fresh=String(randomInt(1000000)).padStart(6,'0');
 await env.DB.prepare('INSERT OR REPLACE INTO email_code VALUES(?,?,?)').bind(email,sha(email+fresh),time+300).run();
 if(env.MAIL_DEMO){console.log('OTP for '+email+': '+fresh);return 'ok';}
 try{
  const res=await fetch(env.MAIL_WEBHOOK_URL,{method:'POST',signal:AbortSignal.timeout(8000),body:JSON.stringify({secret:env.MAIL_WEBHOOK_SECRET,to:email,code:fresh})});
  return (await res.json()).sent?'ok':'unavailable';
 }catch{return 'unavailable';}
}
"""
files["hosting/schema.sql"] = load("hosting/schema.sql") + "\nCREATE TABLE IF NOT EXISTS email_code (email TEXT PRIMARY KEY, digest TEXT NOT NULL, expires INTEGER NOT NULL);\n"
sub("hosting/local-server.mjs", "TWILIO_ACCOUNT_SID:process.env", "MAIL_DEMO:process.env.MAIL_DEMO,MAIL_WEBHOOK_URL:process.env.MAIL_WEBHOOK_URL,MAIL_WEBHOOK_SECRET:process.env.MAIL_WEBHOOK_SECRET,\n TWILIO_ACCOUNT_SID:process.env")

A = "hosting/account.mjs"
line(A, "const phoneOf=", "const phoneOf=data=>typeof data.phone==='string'?data.phone.trim().toLowerCase():''; // email address")
line(A, "const validPhone=", r"const validPhone=v=>v.length<=254&&/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(v);")
for old, new in [("Enter a mobile number with its country code.", "Enter a valid email address."),
                 ("an international phone number", "a valid email address"), ("Phone number or password", "Email or password"),
                 ("Check the number and try again.", "Check the address and try again."), ("uses this number", "uses this email"),
                 ("your mobile number", "your email"), ("SMS sign-in", "Email sign-in")]:
    swap(A, old, new)
swap("hosting/social.mjs", ".slice(0,40).toLowerCase()", ".slice(0,254).toLowerCase()")

C = "public/account.js"
resub(C, r'<label for="entry-phone">.*?required></div>', """<label>Email<input type="email" name="phone" autocomplete="email" placeholder="you@gmail.com" maxlength="254" value="'+esc(draft.phone||'')+'" required></label>""")
resub(C, r"draft\.number=f\.get\('phone'\).*?country calling code\.'\);", "draft.phone=f.get('phone').trim().toLowerCase();")
for old, new in [("mobile number", "email address"), ("Your number stays private", "Your email stays private"),
                 ("Check your messages", "Check your email"), ("Verify number", "Verify email"), ("Change number", "Change email"),
                 ("verified number", "verified email"), ("mobile account", "email account"), ("Use an SMS code", "Use an email code")]:
    swap(C, old, new)

for f in ["tests/account.mjs", "tests/club.mjs"]:
    files[f] = re.sub(r"'\+1202555(\d{4})'", r"'u\1@example.com'", load(f))

# ---------- 3. Delete matches and tournaments ----------
sub("public/app.js", "function watchURL(m){", """function removeMatches(ids){
 games.filter(m=>ids.includes(m.id)).forEach(m=>window.SideoutLive?.remove(m));
 games=games.filter(m=>!ids.includes(m.id));persist();id=games[0]?.id;
}
function watchURL(m){""")
sub("public/app.js", "if(action==='rematch'){", """if(action==='remove'){
  if(window.SideoutTournament?.isMatchLocked(current()))return notice('A later tournament round has started.');
  if(confirm('Delete this match? Its score and spectator link will be removed.')){removeMatches([id]);window.sideoutHome?window.sideoutHome():(page='setup',render());}
  return;
 }
 if(action==='rematch'){""")
sub("public/app.js", "${btn('New match','new')}", "${btn('New match','new')}${btn('Delete match','remove','danger')}")
L = "public/live.js"
line(L, "function resume(", """function resume(games){
    games.forEach(m=>{matches.set(m.id,m);if(read(linkKey)[m.id])update(m);});
    // Retry removal of links whose match was deleted while offline.
    Object.entries(read(linkKey)).forEach(([id,l])=>{if(l.closing&&!matches.has(id)){matches.set(id,{id,rev:0});update(matches.get(id));}});
}
function remove(m){const link=read(linkKey)[m.id];if(!link)return;link.closing=true;matches.set(m.id,m);saveLink(m.id,link);blocked.delete(m.id);update(m);}
function forgetTournament(tid){const map=read(toursKey);delete map[tid];localStorage.setItem(toursKey,JSON.stringify(map));}""")
sub(L, "window.SideoutLive={", "window.SideoutLive={remove,forgetTournament,")
T = "public/tournament.js"
sub(T, "button('All tournaments','open')", "button('All tournaments','open')+button('Delete tournament','delete',t.id,'danger')")
sub(T, "case 'open':open(value);break;", """case 'open':open(value);break;
        case 'delete':
          if(!confirm('Delete this tournament and all its matches?'))return;
          window.SideoutLive?.forgetTournament(value);
          removeMatches(games.filter(m=>m.tournamentId===value).map(m=>m.id));
          localStorage.setItem(storageKey,JSON.stringify(all().filter(t=>t.id!==value)));
          open();break;""")

# ---------- 4. UI refresh ----------
files["public/style.css"] = load("public/style.css") + """
/* Professional theme */
:root{--ink:#101c2e;--muted:#5a6678;--accent:#1f5eff;background:#f4f6f9;color:var(--ink);font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
header{background:#101c2e;color:#fff;border:0}.brand{font-style:normal;letter-spacing:.08em;font-size:1.1rem}.brand i{background:#ffc83d;color:#101c2e}
.bar #avatar{background:#26354d;color:#fff}
h1{font-size:clamp(1.7rem,5vw,2.4rem);letter-spacing:-.025em}h2{font-size:1.12rem;letter-spacing:-.01em}
.card,details,.match-row,.entry{background:#fff;border:1px solid #e1e6ee;border-radius:12px;box-shadow:0 1px 3px #101c2e0d}
button,.link{border-color:#d3dae6;border-radius:8px;font-weight:600}
button.primary,.primary{background:#1f5eff;border-color:#1f5eff;color:#fff}.primary:hover{background:#174bd1}
button.danger{color:#b42318;border-color:#f1c4bf;background:#fff}
input,select,textarea{border-color:#cfd7e3;border-radius:8px}input:focus,select:focus,textarea:focus{outline-color:#1f5eff}
.hero,.board,.court-card,.welcome-art{background-color:#162a4a;border-radius:14px}.hero:after,.welcome-art:after,.court-lines{opacity:.2;background-color:transparent}
.score b,.eyebrow,.court-copy .kicker{color:#ffc83d}.kicker,.text-link,summary{color:#1f5eff}
.volley-ball{background:#ffc83d;box-shadow:inset -8px -8px 0 #e5ac1f}
.match-indicator,.avatar-large{background:#fff2cc;color:#6b4a00}.match-indicator.final,.stats-strip>div,.empty{background:#eef1f6;color:var(--muted)}
#tabs:not([hidden]){border-color:#e1e6ee;border-radius:0}#tabs button{color:#6b7789}#tabs button[aria-current=page]{color:#1f5eff}
#tabs button[aria-current=page] span{background:#e8efff}#tabs svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;vertical-align:middle}
"""

if errors:
    sys.exit("Nothing changed. Send me these lines:\n" + "\n".join(errors))
for name, text in files.items():
    Path(name).write_text(text, encoding="utf-8")
Path("tests/sms-account.mjs").unlink(missing_ok=True)  # tested the old SMS flow
print("Updated:", ", ".join(files))
