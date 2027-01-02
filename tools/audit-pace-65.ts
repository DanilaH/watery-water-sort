/** Compare the actual hint routes on both editions, including prepared goal openings. */
import assert from 'node:assert/strict';
import {campaign,campaign64} from '../src/core/campaign';
import {isHard} from '../src/core/difficulty';
import old from '../src/core/levels-v64.json' with {type:'json'};
import shorts from '../src/core/levels-short.json' with {type:'json'};
import {solveHint} from '../src/core/hintSolver';
import {iceOpen,sealedTube,won} from '../src/core/rules';
import {activeKey,attempt,fresh,goalFor,levelByKey,levelFor,levels,moved,replay,seededRestart} from '../src/core/session';

const archived=new Map([...old,...shorts.map(l=>({...l,version:l.version-1}))].map(l=>[l.id,l.id+'@'+l.version]));
function measure(order:number[],previous:boolean){
 const rows=order.map((current,i)=>{
  const save={...fresh(),current},former=archived.get(levels[current].id);
  if(previous&&former)save.attempts[former]=replay(levelByKey(former)!,[],false);
  let s=seededRestart(save);
  const l=levelFor(s),key=activeKey(s),solution=solveHint(attempt(s).board,goalFor(s),key);
  assert(solution.status==='FOUND',key);
  const what=((l.goals?'Д':l.goal?'Б':'')+(l.mini!==undefined?'М':'')+(l.ice!==undefined?'Л':'')+(l.hidden?'С':''))||'К';
  const seals:number[]=[];
  let ice=0;
  for(const [j,m] of solution.path.entries()){
   s=moved(s,m);
   if(sealedTube(attempt(s).board,m.to,goalFor(s)))seals.push(j+1);
   if(!ice&&iceOpen(goalFor(s)))ice=j+1;
  }
  assert(won(attempt(s).board,goalFor(s))&&seals.length,key);
  const hard=previous&&i<100?[15,18,26].includes(i+1)||(i>=19&&(i+1)%5===0):isHard(current);
  return {n:i+1,key,what,colors:l.colors,len:solution.path.length,first:seals[0],ice,hard};
 });
 function longest(predicate:(row:typeof rows[number])=>boolean){
  let count=0,start=0,max=0;
  for(const row of rows){
   count=predicate(row)?count+1:0;
   if(count>max){max=count;start=row.n-count+1;}
  }
  return {start,end:start+max-1,length:max};
 }
 const signature=(i:number)=>rows.slice(i,i+10).map(r=>r.what+r.colors).join(' ');
 const slots=Array.from({length:10},(_,i)=>rows.slice(100).filter(r=>r.len<=12&&(r.n-1)%10===i).length);
 return {moves:rows.reduce((t,r)=>t+r.len,0),longRun:longest(r=>r.n<=100&&r.len>=15),
  hardRun:longest(r=>r.hard),lateReward:longest(r=>r.first>=10),
  distinctTens:new Set([60,70,80,90].map(signature)).size,shortSlots:slots,rows};
}
const before=measure(campaign64,true),after=measure(campaign,false);
assert.equal(before.moves,8488);
assert.equal(after.rows.length,500);
assert.equal(after.distinctTens,4);
assert.equal(after.hardRun.length,1);
assert(after.longRun.length<before.longRun.length/3);
assert(after.shortSlots.filter(Boolean).length>=8);
assert(after.rows[1].first<=3&&after.rows[18].ice<=4&&after.rows[25].first<=3);
assert(after.rows[50].len<=12);
console.log(JSON.stringify({before,after}));
