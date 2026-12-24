const assert=require('node:assert/strict'),{spawn}=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const binary=process.argv[2],base=process.argv[3]||'http://127.0.0.1:8787';
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'sideout-browser-'));
const browser=spawn(binary,['--remote-debugging-pipe','--headless','--disable-gpu','--no-first-run','--user-data-dir='+profile],{stdio:['ignore','ignore','ignore','pipe','pipe'],windowsHide:true});
let seq=0,buffer='',sessionId;const pending=new Map();
browser.stdio[4].on('data',b=>{buffer+=b.toString();let i;while((i=buffer.indexOf('\0'))!==-1){let m=JSON.parse(buffer.slice(0,i));buffer=buffer.slice(i+1);if(pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}}});
function send(method,params={},session){return new Promise((resolve,reject)=>{const id=++seq;pending.set(id,m=>m.error?reject(Error(m.error.message)):resolve(m.result));browser.stdio[3].write(JSON.stringify({id,method,params,sessionId:session})+'\0');});}
async function run(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},sessionId);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description);return r.result.value;}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(expr){for(let n=0;n<40;n++){if(await run(expr))return;await delay(150);}throw Error('Timed out waiting for '+expr);}
const deadline=setTimeout(()=>{browser.kill();process.exit(1);},35000);
(async()=>{
 const {targetId}=await send('Target.createTarget',{url:'about:blank'});({sessionId}=await send('Target.attachToTarget',{targetId,flatten:true}));
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true},sessionId);
 await send('Page.navigate',{url:base},sessionId);
 await wait("!!document.querySelector('#setup')");
 await run(`(()=>{const f=document.querySelector('form');for(const [k,v] of Object.entries({team0:'Test Home',team1:'Test Away',player0_0:'Alice',player0_1:'Bea',player1_0:'Cy',player1_1:'Dee',target:'2',best:'1',rotate:'no',video:'https://youtu.be/demo'})) f.elements[k].value=v;f.querySelector('[data-setup-next]').click();f.requestSubmit()})()`);
 await wait("document.querySelector('.board')!==null");
 await run(`window.point=()=>{for(const action of ['pick:0','type:Attack','player:0'])document.querySelector('[data-act="'+action+'"]').click()};point()`);
 await wait("published===true");
 await send('Network.enable',{},sessionId);
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0},sessionId);
 await run("point()");
 assert.equal(await run("document.querySelector('h1').textContent"),'Test Home wins');
 await run("window.confirm=()=>true;document.querySelector('[data-act=undo]').click()");
 assert.equal(await run("document.querySelector('h1').textContent"),'Set 1');
 await run("point()");
 await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1},sessionId);
 await run('sync()');await wait('published===true');
 const link=await run('watchURL(current())');
 await send('Page.reload',{},sessionId);await wait("document.querySelector('h1')?.textContent==='Test Home wins'");
 const firstId=await run('current().id');
 await run("document.querySelector('[data-act=rematch]').click()");
 assert.equal(await run("document.querySelectorAll('input[name^=player]').length"),24);
 assert.equal(await run("document.querySelector('[name=player0_1]').value"),'Bea');
 assert.equal(await run("document.querySelector('[name=rotate]').value"),'no');
 await run("document.querySelector('[name=player0_1]').value='New teammate';document.querySelector('#setup').requestSubmit()");
 assert.notEqual(await run('current().id'),firstId);
 assert.equal(await run('current().events.length'),0);
 assert.equal(await run('games[1].teams[0].players[1]'),'Bea');
 await run("document.querySelector('[data-act=new]').click();const choice=document.querySelector('[data-roster=\"1\"]');choice.value='0';choice.dispatchEvent(new Event('change',{bubbles:true}))");
 assert.equal(await run("document.querySelector('[name=player1_1]').value"),'New teammate');
 await send('Page.navigate',{url:link},sessionId);await wait("document.querySelector('.eyebrow')?.textContent.includes('SPECTATOR')");
 assert.equal(await run("document.querySelector('h1').textContent"),'Test Home wins');
 assert.equal(await run("document.querySelectorAll('[data-act]').length"),0);
 assert.equal(await run("document.querySelector('a.link').textContent.includes('Watch live')"),true);
 assert.equal(await run("document.documentElement.scrollWidth<=innerWidth"),true);
 console.log('PASS: mobile setup, offline scoring, undo, final stats, reconnect, reload and spectator screen');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{clearTimeout(deadline);browser.kill();});
