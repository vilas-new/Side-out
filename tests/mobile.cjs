// Run with Playwright and Chromium installed. Uses loopback and a temporary database.
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const tmp=fs.mkdtempSync(require('node:os').tmpdir()+'/sideout-');
const secret=crypto.randomUUID(),base='http://127.0.0.1:8791';
const server=spawn(process.execPath,['hosting/local-server.mjs'],{stdio:'inherit',env:{...process.env,SIDEOUT_BIND:'127.0.0.1',SIDEOUT_PORT:'8791',SIDEOUT_DATA:tmp,WA_NUMBER:'919000000000',WA_PHONE_ID:'456',WA_APP_SECRET:secret,WA_VERIFY_TOKEN:'demo'}});
let browser,p;
const errors=[];
async function phone(){
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(6000);
 page.on('dialog',d=>d.accept());
 await page.goto(base);return page;
}
const click=s=>p.locator(s).first().click(),fill=async obj=>{
 for(const [k,v] of Object.entries(obj))await p.locator('[name='+k+']').first().fill(v);
};
async function photo(){
 await p.locator('[data-photo]').setInputFiles('public/icon-512.png');
 await p.waitForSelector('.picker img:not([hidden])');
}
async function sign(number,name){
 await click('[data-entry=wa]');
 const text=new URL(await p.locator('a[href^="https://wa.me"]').getAttribute('href')).searchParams.get('text');
 const body=JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:'456'},messages:[{from:number,type:'text',text:{body:text}}]}}]}]});
 const response=await fetch(base+'/api/whatsapp',{method:'POST',headers:{'X-Hub-Signature-256':'sha256='+crypto.createHmac('sha256',secret).update(body).digest('hex')},body});
 assert.equal(response.status,200);
 if(name){
  await fill({name});await photo();await p.check('[name=adult]');await click('#identity-form .primary');
 }
 await p.waitForSelector('[data-ui=score]');
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
}
(async()=>{
 for(let i=0;i<60;i++){if(await fetch(base).then(r=>r.ok).catch(()=>false))break;await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium'});
 if(server.exitCode!=null)throw Error('Test server unavailable');
 p=await phone();await sign('919123456789','Asha');
 await p.reload();await p.waitForSelector('#avatar img');
 await click('#avatar');await fill({name:'Asha K'});await click('#edit-card button:not([type])');await p.waitForSelector('h1:text("Asha K")');
 await click('[data-tab=start]');
 await fill({team0:'North',player0_0:'Asha K',team1:'South',player1_0:'Jo',target:'2',venue:'Bengaluru Indoor'});
 await p.selectOption('[name=best]','1');await photo();await click('#setup .primary');
 await click('[data-live] summary');await click('[data-live-action=start]');await p.waitForSelector('[data-live-action=share]');
 const url=await p.locator('[data-live] input').inputValue();
 const viewer=await phone(),scorer=p;
 p=viewer;await sign('919000000001','Jo');
 await p.waitForFunction(()=>document.querySelector('#around img')?.naturalWidth>0);
 assert.match(await p.innerText('#around'),/Bengaluru Indoor/);
 if(process.env.SCREEN)await p.screenshot({path:'/tmp/home.png'});
 await click('[data-watch]');await p.waitForSelector('#social-content .cover');
 await click('[data-social=players]');await fill({handle:'asha'});await click('#find-players button');
 await p.waitForFunction(()=>document.querySelector('.row .portrait')?.naturalWidth>0);
 await p.goto(url);await p.waitForFunction(()=>document.querySelector('main img')?.naturalWidth>0);
 p=scorer;
 const point=async()=>{for(const step of ['pick:0','type:Attack','player:0'])await click('[data-act="'+step+'"]');};
 await point();await point();await p.waitForSelector('h1:text("North wins")');
 await click('[data-act=undo]');await point();
 await click('[data-live] summary');await click('[data-live-action=stop]');await p.waitForSelector('[data-live-action=start]');
 assert.equal((await fetch(url.replace('/m/','/api/photo/match/'))).status,404);
 await click('[data-tab=tours]');await click('[data-tour=new]');
 await fill({title:'Open Cup',venue:'City Stadium',name0:'Blue',name1:'Red',p0_0:'A',p1_0:'B'});await photo();
 await click('[data-tour=add]');await fill({name2:'Gold',p2_0:'C'});await click('[data-tour=create]');
 await click('summary:text("Edit fixtures")');await click('[data-tour=reseed]');
 const first=()=>p.locator('[data-tour=fixture]').first().getAttribute('data-value');
 const before=await first();
 await click('[data-fixture] summary');await fill({court:'Court 1'});await click('[data-tour=schedule]');
 await click('summary:text("Edit fixtures")');await click('[data-tour=reorder]');
 assert.notEqual(await first(),before);
 await click('summary:text("Tournament live scores")');await click('[data-publish-tour]');await click('[data-tour=fixture]');
 await click('#pregame .primary');
 assert.match(await p.innerText('.venue'),/City Stadium · Court 1/);
 await p.waitForSelector('[data-live-action=share]',{state:'attached'});
 await viewer.goto(base);await viewer.waitForFunction(()=>document.querySelector('#around img')?.naturalWidth>0);
 assert.match(await viewer.innerText('#around'),/Open Cup/);
 await click('[data-tour-home]');assert.equal(await p.locator('[data-tour=reseed]').count(),0);
 await click('#avatar');
 await p.check('#show-phone');await p.waitForSelector('#notice:text("Search preference saved")');
 await viewer.click('[data-ui=discover]');await viewer.click('[data-social=players]');
 await viewer.fill('[name=handle]','9123456789');await viewer.click('#find-players button');
 await viewer.waitForSelector('.player-name b:text("Asha K")');
 // A registered player must opt in to check-in and public stats separately.
 const viewerHandle=await viewer.evaluate(()=>SideoutAccount.session().handle);
 await click('[data-tab=start]');await fill({team0:'City',team1:'Metro',target:'2'});
 await p.selectOption('[name=best]','1');await click('[data-roster-me="1"]');
 await click('[data-pick-account="0"]');await p.fill('.roster-search input','@'+viewerHandle);
 await click('.roster-search button');await click('.roster-search .wide');
 assert.equal(await p.inputValue('[name=player0_0]'),'Jo');
 await click('#setup .primary');await click('[data-live] summary');await click('[data-live-action=start]');
 await p.waitForSelector('[data-live-action=share]');
 const matchId=(await p.locator('[data-live] input').inputValue()).split('/').pop();
 await viewer.goto(base+'/?match='+matchId);await viewer.click('[data-social=join]');
 await viewer.waitForSelector('#notice:text("Roster confirmed")');
 await point();await point();await click('[data-live] summary');await click('[data-live-action=stop]');
 await p.waitForSelector('[data-live-action=start]');
 await click('[data-tab=home]');await click('[data-ui=online-players]');await fill({handle:viewerHandle});
 await click('#find-players button');await click('[data-social=career]');await p.waitForSelector('#career:has-text("private")');
 await viewer.click('#avatar');await viewer.waitForSelector('[data-forget]',{state:'attached'});
 assert.deepEqual(await viewer.locator('.stats-strip b').allTextContents(),['1','2','1']);
 await viewer.check('#show-career');await viewer.waitForSelector('#notice:text("Stats visibility saved")');
 await p.evaluate(()=>sideoutBack());await click('[data-social=career]');await click('[data-vs-me]');
 await p.waitForSelector('.career-table tbody tr:first-child td:nth-child(3)');
 assert.deepEqual(await p.locator('.career-table tbody tr:nth-child(2) td').allTextContents(),['Points','2','0']);
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await click('#avatar');await click('#backup summary');await p.waitForSelector('#backup:has-text("No cloud backup")');
 await click('[data-backup=save]');await p.waitForSelector('#backup [role=status]:text("Saved")');
 const count=await p.evaluate(()=>games.length),fresh=await phone();p=fresh;await sign('919123456789');
 await click('#avatar');await click('#backup summary');await p.waitForSelector('#backup [role=status]:text("Saved")');
 await click('[data-backup=restore]');await p.waitForSelector('#backup [role=status]:text("Restored")');
 await click('[data-backup=restore]');await p.waitForSelector('#backup [role=status]:text("No missing")');
 await p.reload();assert.equal(await p.evaluate(()=>games.length),count);
 assert.equal(await p.evaluate(()=>localStorage.getItem('sideout.live-links.v1')),null);
 await click('[data-tab=tours]');await click('[data-tour=open]');await p.waitForSelector('[data-tour=fixture]');
 await click('#avatar');await p.waitForSelector('#show-career:enabled');
 assert.deepEqual(await p.locator('.stats-strip b').allTextContents(),['1','0','1']);
 await fresh.close();p=scorer;
 console.log('PASS roster selection, opt-in comparison, stop sharing, fresh-device restore and duplicate prevention');
 await click('[data-tab=home]');await click('[data-ui=register]');
 await fill({title:'Invite cup',teams:'Falcons\nEagles'});await click('#room-create .primary');
 await p.waitForSelector('[data-room=invite]');
 const room=await p.evaluate(()=>JSON.parse(localStorage.getItem('sideout.rooms.v1'))[0].id);
 await viewer.goto(base+'/?room='+room);
 await viewer.fill('#room-register input','Jo');await viewer.click('#room-register button');
 await viewer.waitForSelector('text=Waiting for the organiser');
 await click('[data-room=refresh]');await click('[data-room=reject]');
 await p.waitForSelector('.log:text("rejected")');await viewer.click('[data-room=refresh]');
 await viewer.waitForSelector('text=Registration declined');
 await click('[data-room=close]');await click('[data-room=reopen]');await click('[data-room=delete]');await p.waitForSelector('#room-create');
 await click('#avatar');await click('[data-entry=logout]');await sign('919123456789');
 await p.waitForSelector('#avatar img');await click('#avatar');await click('[data-clear-photo]');await click('#edit-card button:not([type])');
 await p.waitForSelector('#avatar img',{state:'detached'});
 await click('[data-entry=logout]');await click('[data-entry=device]');await fill({name:'Local'});await click('#identity-form .primary');await p.waitForSelector('[data-ui=score]');
 await click('[data-tab=tours]');await click('[data-tour=open]');
 assert.equal(await p.locator('[data-tour=reorder],[data-tour=delete],[data-tour=schedule]').count(),0);
 await p.context().setOffline(true);await p.reload();await p.waitForSelector('[data-ui=score]');
 assert.deepEqual(errors,[]);
 console.log('PASS mobile onboarding, photos, live banners, venue, spectator, revoke, scoring, undo, fixture changes, tournament sharing, returning login and offline reload');
})().catch(async e=>{console.error(errors,e);if(p)console.error((await p.innerText('body')).slice(0,700));process.exitCode=1;}).finally(async()=>{await browser?.close();server.kill();fs.rmSync(tmp,{recursive:true,force:true});});
