(function(){
function options(pairs){return pairs.map(([i,name])=>`<option value="${i}">${esc(name)}</option>`).join('');}
function controls(m,r){
 if(r.finished)return '';
 const sides=m.teams.map((t,side)=>{
   const roster=t.players.map((name,i)=>[i,name]);
   const on=roster.filter(([i])=>r.lineups[side].includes(i));
   const bench=roster.filter(([i])=>!r.lineups[side].includes(i));
   const source=r.liberos[side];
   const exchange=bench.length?`<div class="cols"><label>Coming off<select id="off-${side}">${options(on)}</select></label><label>Coming on<select id="on-${side}">${options(bench)}</select></label></div><div class="row"><button data-court="sub" data-side="${side}">Substitute</button><button data-court="libero" data-side="${side}">${source?'Restore libero exchange':'Libero exchange'}</button></div>`:'';
   return `<details data-panel="side-${side}"><summary>${esc(t.name)} · team controls</summary><p>On court · ${on.map(([,n])=>esc(n)).join(', ')}</p>${exchange}<p class="tag">Timeouts ${r.timeouts[side]} · Substitutions ${r.substitutions[side]} this set</p><div class="row"><button data-side="${side}" data-court="timeout">Timeout</button><button data-side="${side}" data-court="yellow">Yellow card</button><button data-side="${side}" data-court="red">Red card</button><button data-side="${side}" data-court="injury">Record injury</button>${!r.points[0]&&!r.points[1]?`<button data-side="${side}" data-court="firstServe">Give first serve</button>`:''}${!m.tournamentId?`<button data-side="${side}" data-court="walkover">Award walkover</button>`:''}</div></details>`;
 }).join('');
 return `<details data-panel="controls"><summary>Match controls</summary>${sides}<div class="row"><button data-court="replay">Replayed rally</button>${!m.tournamentId?'<button data-court="abandon">Abandon match</button>':''}</div></details>`;
}
function report(m,r){
 const rows=m.teams.map((t,i)=>{const received=r.serveRallies[1-i];return `<tr><td>${esc(t.name)}</td><td>${r.servicePoints[i]}</td><td>${received?Math.round(100*r.receivePoints[i]/received)+'%':'—'}</td><td>${r.longestRun[i]}</td></tr>`}).join('');
 return `<details><summary>Match statistics &amp; officials’ log</summary><div class="scroll"><table><thead><tr><th>Team</th><th>Service points</th><th>Side-out</th><th>Best service run</th></tr></thead><tbody>${rows}</tbody></table></div>${r.notes.map(n=>`<div class="log">${esc(n)}</div>`).join('')}</details>`;
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-court]');if(!b||view||page!=='game')return;
 const m=current(), r=replay(m), side=Number(b.dataset.side||0),action=b.dataset.court;
 if(r.finished||window.SideoutTournament?.isMatchLocked(m))return;
 let event;
 switch(action){
 case 'timeout':
   if(r.timeouts[side]>=2&&!confirm('Two timeouts have been recorded this set. Allow an additional local-rule timeout?'))return;
   event={kind:'timeout',side};break;
 case 'firstServe':event={kind:'firstServe',side,player:r.lineups[side][0]};break;
 case 'sub':case 'libero':{
   let out=+document.querySelector('#off-'+side).value,into=+document.querySelector('#on-'+side).value;
   const exchange=r.liberos[side];
   if(action==='libero'&&exchange){out=exchange.player;into=exchange.replaced;}
   if(action==='sub'&&exchange&&(out===exchange.player||into===exchange.replaced)){notice('Restore the libero exchange first.');return;}
   if(action==='sub'&&r.substitutions[side]>=6&&!confirm('Six substitutions recorded. Allow another under local rules?'))return;
   event={kind:action,side,out,into};break;
 }
 case 'red':
   if(!confirm('Award the opponent one point and the serve?'))return;
   event={kind:'point',type:'Penalty',player:null,winner:1-side};break;
 case 'walkover':case 'abandon':{
   const label=action==='abandon'?'Abandoned':'Walkover';
   if(!confirm(action==='abandon'?'End this match as abandoned?':'Award the match to '+m.teams[side].name+'?'))return;
   event={kind:'end',label,winner:action==='abandon'?null:side};break;
 }
 default:event={kind:'note',side,label:{yellow:'Yellow card',injury:'Injury',replay:'Replayed rally'}[action]};
 }
 change(game=>game.events.push(event));
});
window.SideoutCourt={controls,report};
})();
