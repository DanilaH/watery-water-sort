/** Run manually: node --import tsx tools/audit-difficulty-64.ts > difficulty.json
 * Count choices, not players. Origins and destinations are one-based. Advice
 * uses the real starting state, with any prefilled goals and no extra bottle.
 */
import assert from 'node:assert/strict';
import {campaign} from '../src/core/campaign';
import {isHard} from '../src/core/difficulty';
import {solveHint} from '../src/core/hintSolver';
import {moves,transition,type Board,type Goals,type Move} from '../src/core/rules';
import {activeKey,attempt,fresh,goalFor,levelFor,seededRestart} from '../src/core/session';
import {positionKey,solve} from '../src/core/solver';

const label=(m:Move)=>[m.from+1,m.to+1].join('→');
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);

// Ignore masks AND vessel roles, so even recoloured repeats with different
// powers would be flagged for review. Break colour ties by enumerating just
// the colours with identical occurrence patterns, not all permutations.
function fingerprint(board:Board){
 const colours=[...new Set(board.flat())];
 const signature=(c:number)=>board.map(t=>t.map(v=>Number(v===c)).join('')).sort().join('|');
 const patterns=new Map(colours.map(c=>[c,signature(c)]));
 const keys=[...patterns.values()].sort();
 const order=new Map<number,number>();
 let best:string|undefined;
 function visit(){
  if(order.size===colours.length){
   const key=board.map(t=>t.map(c=>order.get(c)).join('')).sort().join('|');
   if(best===undefined||key<best)best=key;
   return;
  }
  for(const c of colours){
   if(order.has(c)||patterns.get(c)!==keys[order.size])continue;
   order.set(c,order.size);visit();order.delete(c);
  }
 }
 visit();
 return best!;
}

const layouts=new Map<string,number[]>();
function check(current:number,index:number){
 const stage=index+1,s=seededRestart({...fresh(),current}),level=levelFor(s);
 const board=attempt(s).board,rules=goalFor(s),key=activeKey(s);
 const signature=fingerprint(board);
 layouts.set(signature,[...(layouts.get(signature)??[]),stage]);
 const route=solveHint(board,rules,key);
 assert(route.status==='FOUND'&&route.nodes===0&&route.path.length,stage+' missing prepared route');
 // Only cache within a level. Each legal move still counts separately, even
 // when either of two empty tubes leads to physically equivalent positions.
 const checked=new Map<string,boolean>();
 function playable(b:Board,g?:Goals){
  const k=positionKey(b,g);
  if(!checked.has(k)){
   const result=solve(b,600000,8000,g);
   assert.notEqual(result.status,'UNKNOWN',stage+' inconclusive '+k);
   checked.set(k,result.status==='FOUND');
  }
  return checked.get(k)!;
 }
 const first=moves(board,rules),good=[];
 for(const m of first){
  const a=transition(board,m,rules);
  if(!playable(a.board,a.rules))continue;
  const second=moves(a.board,a.rules);
  const viable=second.filter(n=>{
   const b=transition(a.board,n,a.rules);
   return playable(b.board,b.rules);
  });
  assert(viable.length,stage+' no continuation after '+label(m));
  good.push({move:label(m),amount:m.amount,second:second.length,safeSecond:viable.length,next:viable.map(label)});
 }
 const tip=label(route.path[0]);
 assert(good.some(x=>x.move===tip),stage+' unsafe first hint');
 const hidden=level.hidden;
 if(index>=100&&hidden){
  assert.equal(hidden.length,2);
  assert(hidden.every(mask=>mask.layers.length===1));
  const [[a,i],[b,j]]=hidden.map(h=>[h.index,h.layers[0]]);
  const swap=board.map(t=>t.slice());
  [swap[a][i],swap[b][j]]=[swap[b][j],swap[a][i]];
  const alt=transition(swap,route.path[0],rules);
  assert(playable(alt.board,alt.rules),stage+' hidden swap invalidates first hint');
 }
 return {stage,key,hidden:!!hidden,hard:isHard(current),length:route.path.length,tip,
  first:first.length,safeFirst:good.length,second:sum(good.map(m=>m.second)),
  safeSecond:sum(good.map(m=>m.safeSecond)),good};
}
const rows=campaign.map(check);
assert.equal(rows.length,500);
type Row=typeof rows[number];
function summary(batch:Row[]){
 const lengths=batch.map(x=>x.length).sort((a,b)=>a-b);
 return {from:batch[0].stage,to:batch.at(-1)!.stage,hard:batch.filter(x=>x.hard).length,
  min:lengths[0],mean:+(sum(lengths)/batch.length).toFixed(2),max:lengths.at(-1),
  first:sum(batch.map(x=>x.first)),safeFirst:sum(batch.map(x=>x.safeFirst)),
  second:sum(batch.map(x=>x.second)),safeSecond:sum(batch.map(x=>x.safeSecond)),
  hasBadOpening:batch.filter(x=>x.safeFirst<x.first).length,
  hasBadSecond:batch.filter(x=>x.safeSecond<x.second).length,
  firstRiskOnSecond:batch.filter(x=>x.safeFirst===x.first&&x.safeSecond<x.second).length,
  afterHint:batch.filter(x=>x.good.some(m=>m.move===x.tip&&m.safeSecond<m.second)).length,
  singleOpening:batch.filter(x=>x.safeFirst===1).map(x=>x.stage),
  hidden:batch.filter(x=>x.hidden).length};
}
const streaks:number[][]=[];
for(const {stage,hard} of rows){
 if(!hard)continue;
 const prev=streaks.at(-1);
 if(prev&&prev.at(-1)===stage-1)prev.push(stage);
 else streaks.push([stage]);
}
const chapters=Array.from({length:10},(_,i)=>summary(rows.slice(i*50,i*50+50)));
console.log(JSON.stringify({all:summary(rows),original:summary(rows.slice(0,100)),
 extension:summary(rows.slice(100)),chapters,hardStreaks:streaks.filter(g=>g.length>=3),
 repeats:[...layouts.values()].filter(g=>g.length>1),rows},null,2));
