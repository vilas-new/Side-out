// Run separately with port 8791 available and CHROME pointing to Chromium.
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),fs=require('node:fs'),assert=require('node:assert/strict'),os=require('node:os');
const tmp=fs.mkdtempSync(os.tmpdir()+'/sideout-reg-'),base='http://127.0.0.1:8791';
const server=spawn(process.execPath,['hosting/local-server.mjs'],{stdio:'inherit',env:{...process.env,SIDEOUT_BIND:'127.0.0.1',SIDEOUT_PORT:'8791',SIDEOUT_DATA:tmp}});
let browser,p;
const errors=[];
(async()=>{
 for(let i=0;i<60;i++){if(await fetch(base).then(r=>r.ok).catch(()=>false))break;await new Promise(resolve=>setTimeout(resolve,100));}
 browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium'});
 p=await browser.newPage({viewport:{width:320,height:700},isMobile:true,hasTouch:true});
 p.setDefaultTimeout(5000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 const click=s=>p.locator(s).first().click(),back=()=>p.evaluate(()=>sideoutBack());
 const fill=async obj=>{for(const [k,v] of Object.entries(obj))await p.locator('[name='+k+']').fill(v);};
 const fits=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 const stats=async values=>{await click('#avatar');assert.deepEqual(await p.locator('.stats-strip b').allTextContents(),values.map(String));};
 await p.goto(base);await click('[data-entry=device]');await fill({name:'Vilas'});await click('#identity-form .primary');
 await click('[data-ui=register]');await fill({title:'Keep me',teams:'A\nB',capacity:'9'});await click('#room-create .primary');
 await p.waitForSelector('[data-entry=cancel]');assert.ok(await p.isVisible('#tabs'));assert.ok(await back());
 assert.equal(await p.inputValue('[name=title]'),'Keep me');assert.equal(await p.inputValue('[name=teams]'),'A\nB');
 await click('[data-tab=start]');await fill({team0:'Local',team1:'Other',player0_0:'Ben',player1_0:'Jo',venue:'Mysuru'});
 await p.goBack();await p.waitForSelector('[data-ui=score]');await p.reload();await click('[data-tab=start]');
 assert.equal(await p.inputValue('[name=venue]'),'Mysuru');await click('#setup .primary');
 await click('[data-live] summary');await click('[data-live-action=start]');await click('[data-entry=cancel]');await p.waitForSelector('.board');
 await click('[data-panel=controls] summary');await click('[data-panel=side-0] summary');await click('[data-court=timeout]');
 assert.ok(await p.isVisible('[data-court=timeout]'));
 await click('[data-tab=tours]');await click('[data-tour=new]');
 await fill({title:'Open',name0:'Home',name1:'Visitors',p0_0:'Vilas',p1_0:'Jo',target:'3'});
 assert.equal(await p.getAttribute('[name=p0_0]','data-player-id'),'');
 await click('[data-roster-me="0"]');
 await p.selectOption('[name=best]','1');
 for(let i=2;i<4;i++){await click('[data-tour=add]');await fill({['name'+i]:'Team '+i,['p'+i+'_0']:'Player '+i});}
 await back();await p.reload();await click('[data-tab=tours]');await click('[data-tour=new]');
 assert.equal(await p.inputValue('[name=name3]'),'Team 3');await click('[data-tour=create]');await fits();
 const tid=await p.locator('[data-tid]').getAttribute('data-tid');
 const fixtures=await p.evaluate(()=>SideoutTournament.schedule(JSON.parse(localStorage.getItem('sideout.tournaments.v1'))[0],new Map()).fs.filter(f=>f.sides.includes(0)));
 for(const f of fixtures){
  const side=f.sides.indexOf(0);
  await click('[data-tour=fixture][data-value="'+f.id+'"]');await fits();
  await p.selectOption('[name=toss]','1');await click('#pregame .primary');
  assert.equal(await p.evaluate(()=>replay(current()).serve),1);
  for(let i=0;i<3;i++)for(const a of ['pick:'+side,'type:Attack','player:0'])await click('[data-act="'+a+'"]');
  await click('[data-tour-home]');
 }
 await stats([3,9,3]);
 async function link(slot){
  await p.evaluate(id=>SideoutTournament.open(id),tid);await click('summary:text("My stats")');
  await p.selectOption('#link-slot',slot);await click('[data-tour=link]');
 }
 await link('');await stats([0,0,0]);await link('0-0');await stats([3,9,3]);
 await click('[data-tab=tours]');await click('[data-tour=new]');await fill({title:'Five',name0:'Red',name1:'Green',p0_0:'A',p1_0:'B'});
 await p.selectOption('[name=format]','cup');
 for(let i=2;i<5;i++){await click('[data-tour=add]');await fill({['name'+i]:'Team '+i,['p'+i+'_0']:'Player '+i});}
 await click('[data-tour=create]');await fits();
 assert.equal(await p.locator('.draw-grid .pair').count(),7);
 assert.equal(await p.getByText('Bye',{exact:true}).count(),3);
 assert.deepEqual(errors,[]);console.log('PASS 320px drafts, Back, sign-in returns, controls, toss, three matches / nine points, relinking, five-team bracket.');
})().catch(async e=>{console.error(e,errors);if(p)console.error((await p.innerText('body')).slice(0,600));process.exitCode=1;}).finally(async()=>{await browser?.close();server.kill();fs.rmSync(tmp,{recursive:true,force:true});});
