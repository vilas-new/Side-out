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
 const ref=await phone(),player=await phone(),scorer=await phone();
 const pick=async()=>{
  await click('.official-picker summary');await click('[data-official=choose]');
  await click('.umpire-result');assert.match(await p.innerText('.official-picker summary'),/Shreya/);
 };
 p=ref;await sign('919000000111','Shreya');await click('#avatar');await click('[data-official=register]');
 await p.waitForSelector('[data-official=pause]');
 p=player;await sign('919000000222','Arun');
 p=scorer;await sign('919000000333','Vilas');
 await click('[data-tab=start]');await fill({team0:'Blues',team1:'Reds',target:'2'});
 await p.selectOption('[name=best]','1');await click('[data-roster-me="0"]');
 await click('[data-pick-account="1"]');await p.fill('.roster-search input','Arun');
 await click('.roster-search button');await click('.roster-search .wide');await pick();
 await p.reload();await click('[data-tab=start]');assert.match(await p.innerText('.official-picker summary'),/Shreya/);
 await click('#setup .primary');await click('[data-live] summary');await click('[data-live-action=start]');
 await p.waitForSelector('[data-live-action=share]');
 const match=(await p.locator('[data-live] input').inputValue()).split('/').pop();
 p=ref;await click('[data-official=refresh]');await click('[data-official=accept]');await p.waitForSelector('#notice:text("Assignment accepted")');
 p=player;await p.goto(base+'/?match='+match);await p.waitForSelector('[data-shared-umpire]:has-text("Shreya")');
 await click('[data-social=join]');await p.waitForSelector('#notice:text("Roster confirmed")');
 assert.equal(await p.locator('[data-official=jump]').count(),0);
 p=scorer;await click('.official-picker summary');await p.waitForSelector('[data-official-status]:has-text("Confirmed")');
 for(let i=0;i<2;i++)for(const s of ['pick:0','type:Attack','player:0'])await click('[data-act="'+s+'"]');
 await p.waitForFunction(()=>{const m=current();return JSON.parse(localStorage.getItem('sideout.live-links.v1'))[m.id].ack===m.rev;});
 p=player;await p.reload();await click('[data-official=jump]');await p.selectOption('[data-feedback] select','9');await click('[data-official=rate]');
 await p.waitForSelector('#notice:text("Rating saved")');
 p=scorer;await click('[data-live] summary');await click('[data-live-action=stop]');await p.waitForSelector('[data-live-action=start]');
 await click('#avatar');await p.selectOption('[data-feedback] select','7');await click('[data-official=rate]');await p.waitForSelector('#notice:text("Rating saved")');
 p=ref;await p.reload();await click('#avatar');await p.waitForSelector('#officials:has-text("8.0/10")');await click('[data-past] summary');
 assert.match(await p.innerText('[data-past]'),/Blues vs Reds/);assert.match(await p.innerText('[data-past]'),/Completed/);
 for(const page of [ref,player,scorer])assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 p=scorer;await click('[data-tab=tours]');await click('[data-tour=new]');
 await fill({title:'Finals',name0:'Youth',name1:'Stars',p0_0:'A',p1_0:'B'});
 await click('[data-tour=create]');await click('[data-tour=fixture]');await pick();await click('#pregame .primary');
 assert.equal(await p.evaluate(()=>current().umpire.name),'Shreya');
 await click('[data-tour-home]');await p.waitForSelector('text=Umpire selection');
 assert.deepEqual(errors,[]);
 console.log('PASS three accounts, registration, quick and tournament assignment, acceptance, post-match ratings and retained history');
})().catch(async e=>{console.error(errors,e);if(p)console.error((await p.innerText('body')).slice(0,1000));process.exitCode=1;}).finally(async()=>{await browser?.close();server.kill();fs.rmSync(tmp,{recursive:true,force:true});});
