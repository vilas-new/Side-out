/* Pass the path to an installed Playwright package. Runs in a temporary club database. */
const {webkit,devices}=require(process.argv[2]||'playwright');
const {spawn}=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sideout-ios-'));
const base='http://127.0.0.1:8791';
const crypto=require('node:crypto'),secret=crypto.randomUUID();
const server=spawn(process.execPath,['hosting/local-server.mjs'],{env:{...process.env,SIDEOUT_DATA:tmp,SIDEOUT_PORT:'8791',WA_PHONE_ID:'123',WA_NUMBER:'919876543210',WA_APP_SECRET:secret,WA_VERIFY_TOKEN:'demo',SIDEOUT_BIND:'127.0.0.1'},stdio:'ignore',windowsHide:true});
const sleep=n=>new Promise(r=>setTimeout(r,n));
let browser;
(async()=>{
 for(let i=0;i<50;i++){if(await fetch(base).then(r=>r.ok).catch(()=>false))break;await sleep(100);}

 browser=await webkit.launch();const errors=[];
 async function phone(){
  const ctx=await browser.newContext({...devices['iPhone 13']});
  const p=await ctx.newPage();p.setDefaultTimeout(13000);p.on('pageerror',e=>errors.push(e.message));
  await p.goto(base);await p.locator('[data-entry=wa]').waitFor();return p;
 }
 async function identity(p,name){
  const form=p.locator('#identity-form');
  await form.locator('[name=name]').fill(name);
  const position=form.locator('[name=position]');
  if(await position.evaluate(el=>el.tagName==='SELECT'))await position.selectOption({label:'Setter'});else await position.fill('Setter');
  await form.getByRole('button',{name:/create player profile/i}).click();
 }
 async function register(p,name,phone){
  await p.click('[data-entry=wa]');
  const text=new URL(await p.locator('a[href^="https://wa.me"]').getAttribute('href')).searchParams.get('text');
  const body=JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:'123'},messages:[{from:'91'+phone,type:'text',text:{body:text}}]}}]}]});
  assert.equal((await fetch(base+'/api/whatsapp',{method:'POST',body,headers:{'X-Hub-Signature-256':'sha256='+crypto.createHmac('sha256',secret).update(body).digest('hex')}})).status,200);
  await p.check('[name=adult]');
  await identity(p,name);
  await p.locator('[data-ui=score]').waitFor();
  return p.evaluate(()=>window.SideoutAccount.session().handle);
 }
 const scorer=await phone(),player=await phone(),fan=await phone();
 await register(scorer,'Scorer','9000000001');const handle=await register(player,'Setter','9000000002');await register(fan,'Watcher','9000000003');
 await fan.click('[data-ui=discover]');await fan.click('[data-social=players]');
 await fan.fill('[name=handle]',handle);await fan.click('#find-players button');
 await fan.locator('.row').filter({hasText:'@'+handle}).getByRole('button',{name:'Follow player',exact:true}).click();
 await fan.getByRole('button',{name:'Unfollow player',exact:true}).waitFor();
 await scorer.locator('[data-ui=score]').click();
 for(const [key,val] of Object.entries({team0:'Eagles',team1:'Falcons',player0_0:'Setter',player1_0:'Sam'}))await scorer.locator('[name='+key+']').fill(val);
 await scorer.locator('[name=target]').fill('2');
 await scorer.locator('[name=best]').selectOption('1');await scorer.getByRole('button',{name:'Start match'}).click();
 await scorer.getByText('Share score online',{exact:true}).click();assert.equal(await scorer.locator('[data-live-code]').count(),0);await scorer.locator('[data-live-action=start]').click();await scorer.locator('[data-live-action=share]').waitFor();
 await player.locator('[data-ui=discover]').click();await player.locator('[data-social=discover]').click();await player.locator('[data-social=match]').click();await player.locator('[data-social=join]').click();await player.getByText('Check-in sent to the scorer.').waitFor();
 await scorer.locator('[data-checkins]').click();await scorer.locator('.requests select').selectOption('0');await scorer.getByRole('button',{name:'Confirm @'+handle}).click();await scorer.locator('.requests').getByText('Remove confirmation',{exact:false}).waitFor();
 await fan.locator('[data-social=feed]').click();await fan.getByRole('heading',{name:'Eagles vs Falcons'}).waitFor();await fan.locator('[data-social=match]').click();
 async function point(){for(const step of ['pick:0','type:Attack','player:0'])await scorer.locator('[data-act="'+step+'"]').click();}
 await point();await fan.getByText('1 – 0',{exact:true}).waitFor({timeout:20000});await point();await fan.getByText('FINAL',{exact:true}).waitFor({timeout:20000});
 await player.click('#avatar');await player.waitForFunction(()=>document.querySelector('.stats-strip')?.innerText.includes('2'));
 assert.deepEqual(await player.locator('.stats-strip b').allTextContents(),['1','2','1']);
 await scorer.locator('[data-act=rematch]').click();assert.equal(await scorer.locator('[name=player0_0]').inputValue(),'Setter');
 await scorer.getByRole('button',{name:'Start match'}).click();await scorer.reload();await scorer.locator('[data-tab=matches]').click();await scorer.locator('.mc[data-act]').first().click();assert.equal(await scorer.locator('.score b').first().innerText(),'0');
 assert.ok(await scorer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await scorer.locator('[data-tab=home]').click();await scorer.locator('[data-ui=tournaments]').click();await scorer.locator('[data-tour=new]').click();
 for(const [k,v] of Object.entries({title:'Local Cup',name0:'North',name1:'South',p0_0:'Pat',p1_0:'Jo'}))await scorer.locator('[name='+k+']').fill(v);
 await scorer.locator('[data-tour=create]').click();await scorer.getByText('Tournament live scores',{exact:true}).click();await scorer.locator('[data-publish-tour]').click();
 await fan.locator('[data-social=discover]').click();
 await fan.getByRole('button',{name:'Local Cup · Fixtures & standings'}).click();
 await fan.getByRole('heading',{name:'Standings'}).waitFor();
 await fan.getByText('Scheduled',{exact:false}).waitFor();
 await scorer.locator('[data-tour=fixture]').first().click();
 await scorer.locator('#pregame .primary').click();
 await fan.locator('[data-social=discover]').click();await fan.getByRole('heading',{name:'North vs South'}).waitFor();
 await fan.locator('section.card').filter({hasText:'North vs South'}).getByRole('button',{name:'Follow tournament',exact:true}).click();
 await fan.getByRole('button',{name:'Unfollow tournament',exact:true}).waitFor();
 await fan.locator('[data-social=feed]').click();await fan.getByRole('heading',{name:'North vs South'}).waitFor();
 assert.deepEqual(errors,[]);
 console.log('PASS: iPhone-sized WebKit, three separate profiles/devices, scorer approval, follower feed, auto-updating score and final, rematch persistence.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();server.kill();});
