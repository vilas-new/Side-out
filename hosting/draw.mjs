// Draws contain team names, scheduling and results only. Use a strict allow-list.
export function cleanDraw(input){
 const text=(v,n)=>typeof v==='string'&&v.length<=n;
 const fixture=k=>/^(?:g[01]|k[1-4])-\d{1,2}(?:-\d{1,2})?$/.test(k);
 if(!input||!text(input.name,80)||!text(input.venue,90)||!['league','cup','pools'].includes(input.format))return null;
 const {name,venue,format,teams,order}=input;
 if(!Array.isArray(teams)||teams.length<(format==='pools'?4:2)||teams.length>16||
    !teams.every(t=>text(t,60)&&t.trim())||!Array.isArray(order)||order.length>120||
    !order.every(k=>typeof k==='string'&&fixture(k)))return null;
 const locations={},scores={};
 for(const [k,v] of Object.entries(input.locations||{})){
  if(!fixture(k)||!v||!text(v.court||'',45)||!text(v.time||'',30))return null;
  locations[k]={court:v.court||'',time:v.time||''};
 }
 const pair=a=>Array.isArray(a)&&a.length===2&&a.every(n=>Number.isInteger(n)&&n>=0&&n<100000);
 for(const [k,v] of Object.entries(input.scores||{})){
  if(!fixture(k)||!v||!pair(v.wins)||!Array.isArray(v.sets)||v.sets.length>5||!v.sets.every(pair))return null;
  scores[k]={wins:v.wins,sets:v.sets,finished:v.finished===true};
 }
 return {name,venue,format,teams,order,locations,scores};
}
