const assert=require('node:assert/strict');
const {schedule,leaderboard}=require('../public/tournament.js');
function event(size,format){
    return {format,teams:Array.from({length:size},(_,i)=>({name:'Team '+i,players:['Player '+i]}))};
}
function win(side=0){
    return {finished:true,wins:side?[0,1]:[1,0],sets:[side?[0,2]:[2,0]],stats:[0,1].map(i=>[{Attack:i===side?2:0,Block:0,Ace:0,Error:0}])};
}
for(let size=2;size<=16;size++){
    for(const format of ['league','cup','pools']){
        if(format==='pools' && size<4)continue;
        const t=event(size,format),results=new Map();
        let c=schedule(t,results);
        assert.equal(c.champion,null);
        const pairs=c.fs.filter(f=>!f.stage).map(f=>f.sides.slice().sort().join(' '));
        assert.equal(new Set(pairs).size,pairs.length);
        if(format==='league')assert.equal(pairs.length,size*(size-1)/2);
        for(let stage=0;stage<8&&c.champion===null;stage++){
            for(const f of c.fs){
                assert.notEqual(f.sides[0],f.sides[1]);
                if(!results.has(f.id))results.set(f.id,win());
            }
            c=schedule(t,results);
        }
        assert.ok(c.champion>=0 && c.champion<size);
        assert.ok(Number.isInteger(c.champion));
        assert.equal(new Set(c.fs.map(f=>f.id)).size,c.fs.length);
        if(format==='cup')assert.equal(c.fs.length,size-1);
        assert.equal(leaderboard(t,{...c,results}).reduce((sum,p)=>sum+p.points,0),2*results.size);
    }
}
const t=event(4,'pools'),results=new Map();
for(const f of schedule(t,results).fs)results.set(f.id,win());
const stages=schedule(t,results);
assert.deepEqual(stages.fs.filter(f=>f.stage===1).map(f=>f.sides),[[0,3],[1,2]]);
results.delete(stages.fs[0].id);
assert.equal(schedule(t,results).fs.some(f=>f.stage),false);
console.log('PASS: league, pools and seeded knockout schedules for 2–16 teams, advancing winners, player totals and score corrections');
