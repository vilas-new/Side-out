const assert = require('node:assert/strict');
const { replay } = require('../public/rules');
const teams = [{players:['A','B']},{players:['C','D']}];
for (const rotate of [false,true]) {
  const m={teams,rules:{best:3,target:2,decider:1,first:0,rotate},events:[]};
  function add(winner,type='Attack',player=0){m.events.push({kind:'point',winner,type,player});}
  add(1,'Error',1);
  assert.equal(replay(m).order[1],rotate ? 1 : 0);
  assert.equal(replay(m).stats[0][1].Error,1);
  add(0); add(0);
  assert.equal(replay(m).sets.length,0);
  add(0);add(1);add(1);
  assert.deepEqual(replay(m).wins,[1,1]);
  add(1);add(1);
  assert.equal(replay(m).finished,true);
  m.events.pop();
  assert.equal(replay(m).finished,false);
}
console.log('PASS: rotation on/off, side-out, errors, win-by-two, deciding set and undo');
const lineup={teams:[{players:['A','B','C','D','E','F','G']},teams[1]],
 rules:{best:3,target:2,decider:2,first:0,rotate:true,starters:[[6,1,2,3,4,5],[1,0]]},
 events:[{kind:'point',winner:0,player:6,type:'Ace'},{kind:'point',winner:0,player:6,type:'Attack'}]};
const result=replay(lineup);
assert.deepEqual(result.order,[6,1]);
assert.equal(result.setsPlayed[0][0],0);assert.equal(result.setsPlayed[0][6],1);
assert.equal(result.stats[0][6].Ace,1);assert.equal(result.stats[0][6].Attack,1);
assert.equal(result.serve,1);
