/* Match state is derived from the saved events so every action can be undone. */
function replay(match) {
  const {teams, rules} = match;
  const starters = () => teams.map((t,i) => rules.starters?.[i]?.slice() || t.players.slice(0, 6).map((_, i) => i));
  const result = {
    points:[0,0], wins:[0,0], order:starters().map(row=>row[0]), serve:rules.first, sets:[], finished:false,
    stats:teams.map(t => t.players.map(() => ({Attack:0,Block:0,Ace:0,Error:0}))),
    lineups:starters(), timeouts:[0,0], substitutions:[0,0], liberos:[null,null],
    servicePoints:[0,0], receivePoints:[0,0], serveRallies:[0,0], longestRun:[0,0],
    setsPlayed:teams.map(t=>t.players.map(()=>0)), rotationPoints:teams.map(()=>Array.from({length:6},()=>[0,0])), momentum:[], notes:[], rallies:0, lastPoint:null
  };
  let run=0; const appearances=[new Set(),new Set()];
  for (const event of match.events) {
    if (result.finished) break;
    const side=event.side;
    switch(event.kind){
      case 'server':
        result.order[result.serve]=event.player;
        continue;
      case 'firstServe':
        result.serve=side;
        result.order[side]=event.player;
        continue;
      case 'timeout':
        result.timeouts[side]++;
        result.notes.push(teams[side].name+' · timeout');
        continue;
      case 'sub':
      case 'libero': {
        const slot=result.lineups[side].indexOf(event.out);
        if(slot<0 || result.lineups[side].includes(event.into))continue;
        result.lineups[side][slot]=event.into;
        if(result.order[side]===event.out)result.order[side]=event.into;
        if(event.kind==='sub')result.substitutions[side]++;
        else result.liberos[side]=result.liberos[side] ? null : {player:event.into,replaced:event.out};
        result.notes.push(teams[side].name+' · '+teams[side].players[event.into]+' for '+teams[side].players[event.out]);
        continue;
      }
      case 'note':
        result.notes.push(teams[side].name+' · '+event.label);
        continue;
      case 'end': {
        result.finished=true;
        result.outcome=event.label;
        result.winner=event.winner;
        result.notes.push(event.label);
        continue;
      }
    }
    const w=event.winner, other=1-w;
    if(w!==0 && w!==1)continue;
    if(event.player!=null && ['Attack','Block','Ace','Error'].includes(event.type)){
      result.stats[event.type==='Error'?other:w][event.player][event.type]++;
    }
    for(let side=0;side<2;side++){
      for(const slot of result.lineups[side]){
        if(!appearances[side].has(slot)){appearances[side].add(slot);result.setsPlayed[side][slot]++;}
      }
      const rotation=result.lineups[side].indexOf(result.order[side]);
      if(rotation>=0)result.rotationPoints[side][rotation][w===side?0:1]++;
    }
    if(event.type==='Penalty')result.notes.push(teams[other].name+' · Red card');
    result.rallies++;
    result.lastPoint=event.type;
    result.serveRallies[result.serve]++;
    if(result.serve===w){
      result.servicePoints[w]++;
      result.longestRun[w]=Math.max(result.longestRun[w],++run);
    }else{
      result.receivePoints[w]++;
      run=0;
      if(rules.rotate){
        const lineup=result.lineups[w];
        result.order[w]=lineup[(lineup.indexOf(result.order[w])+1)%lineup.length];
      }
    }
    result.points[w]++; result.momentum.push({set:result.sets.length+1,gap:result.points[0]-result.points[1]});
    result.serve=w;
    const set=result.sets.length+1;
    const goal=set===rules.best && rules.best>1?rules.decider:rules.target;
    if(result.points[w]>=goal && result.points[w]-result.points[other]>=2) {
      result.sets.push([...result.points]); result.wins[w]++;
      result.finished=result.wins[w]>rules.best/2;
      if(result.finished)result.winner=w;
      else{
        result.points=[0,0]; result.order=starters().map(row=>row[0]); result.serve=(rules.first+set)%2;
        appearances.forEach(a=>a.clear());result.lineups=starters();result.timeouts=[0,0];result.substitutions=[0,0];result.liberos=[null,null];run=0;
      }
    }
  }
  return result;
}
if(typeof module!=='undefined') module.exports={replay};
