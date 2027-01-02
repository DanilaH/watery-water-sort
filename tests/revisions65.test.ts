import {test,expect} from 'vitest';
import archived from '../src/core/levels-v64.json';
import short from '../src/core/levels-short.json';
import {settleEconomy} from '../src/core/economy';
import {activeKey,attempt,fresh,goalFor,levelByKey,levelGoals,levels,moved,replay,startLatest,validSave,type Level,type Save} from '../src/core/session';
import {moves,transition,sealedTube,won,iceOpen} from '../src/core/rules';
import {solveHint} from '../src/core/hintSolver';
import {solve} from '../src/core/solver';
import {targets} from '../src/core/ratings';
import {totalStars} from '../src/core/progress';
import {SaveStore} from '../src/platform/storage';

const previous=[...archived as Level[],...short.map(l=>levelByKey(l.id+'@1')!)];
const current=previous.map(old=>levels.find(l=>l.id===old.id)!);
test('each 0.64 board resumes with either field size and a replay pays no second reward',()=>{
 expect(current).toHaveLength(26);
 for(const [i,l] of current.entries())for(const extra of [false,true]){
  const old=previous[i],key=old.id+'@'+old.version;
  expect(old.version+1).toBe(l.version);
  expect(levelByKey(key)).toEqual(old);
  const route=solveHint([...old.initial,...(extra?[[]]:[])],levelGoals(old),key,extra);
  if(route.status!=='FOUND'||route.nodes)throw Error('Missing archived route '+key);
  const oldAttempt=replay(old,route.path.slice(0,2),extra);
  const before:Save={...fresh(),campaignVersion:2,current:levels.indexOf(l),attempts:{[key]:oldAttempt}};
  const raw=JSON.stringify(before);
  let s=new SaveStore({getItem:()=>raw,setItem:()=>{throw Error('Read only');}}).load().state;
  expect(activeKey(s)).toBe(key);
  expect(attempt(s)).toEqual(oldAttempt);
  s=settleEconomy(route.path.slice(2).reduce(moved,s));
  expect(won(attempt(s).board,goalFor(s))).toBe(true);
  expect(totalStars(s)).toBe(3);
  const balance=structuredClone(s.wallet),record=structuredClone(s.best![key]);
  s=startLatest(s);
  expect(activeKey(s)).toBe(l.id+'@'+l.version);
  s=settleEconomy(l.witness.reduce(moved,s));
  expect(validSave(s)).toBe(true);
  expect(won(attempt(s).board,goalFor(s))).toBe(true);
  expect(totalStars(s)).toBe(3);
  expect(s.best![key]).toEqual(record);
  expect(s.wallet).toEqual(balance);
 }
});

test('the authored hint reaches the early seal at the intended time and only two named puzzles require narrow choices',()=>{
 const firstSeal:Record<string,number>={'water-002':3,'water-005':2,'water-008':3,'water-010':3,'water-032':4,'water-041':3,'water-053':2,'water-071':3,'water-082':2,'water-091':2};
 for(const l of current){
  const key=l.id+'@'+l.version;
  let board=l.initial,g=levelGoals(l);
  expect(solveHint(board,g,key)).toEqual({status:'FOUND',nodes:0,path:l.witness});
  expect(targets(key).three).toBe(l.witness.length);
  let seal=0;
  const narrow:number[]=[];
  const deliberateChoice=l.id==='water-005'||l.id==='water-010';
  for(const [j,m] of l.witness.entries()){
   const options=moves(board,g);
   const count=options.filter(candidate=>{
    const n=transition(board,candidate,g);
    const answer=solve(n.board,50000,1000,n.rules);
    expect(answer.status).not.toBe('UNKNOWN');
    return answer.status==='FOUND';
   }).length;
   if(!deliberateChoice)expect(count,key).toBe(options.length);
   else if(j===0)expect(count,key).toBe(3);
   if(count===1&&options.length>1)narrow.push(j+1);
   const next=transition(board,m,g);
   board=next.board;g=next.rules;
   if(!seal&&sealedTube(board,m.to,g)){
    seal=j+1;
    if(l.ice!==undefined)expect(iceOpen(g)).toBe(true);
   }
  }
  expect(narrow,key).toEqual(l.id==='water-005'?[3]:l.id==='water-010'?[10]:[]);
  if(firstSeal[l.id])expect(seal,key).toBe(firstSeal[l.id]);
  else expect([2,3],key).toContain(seal);
 }
});

test('in 082 the opening uncovers a layer and works for both possible hidden arrangements',()=>{
 const l=current.find(l=>l.id==='water-082')!;
 const [[a,i],[b,j]]=l.hidden!.map(h=>[h.index,h.layers[0]]);
 const swap=structuredClone(l.initial);
 [swap[a][i],swap[b][j]]=[swap[b][j],swap[a][i]];
 expect(swap).not.toEqual(l.initial);
 for(const initial of [l.initial,swap]){
  const first=replay({...l,initial},[l.witness[0]],false);
  expect(first.known).toHaveLength(1);
  expect(solve(first.board).status).toBe('FOUND');
 }
});

test('002 shows the paired pour first in both proven four-move hints',()=>{
 const l=current.find(l=>l.id==='water-002')!;
 const key=l.id+'@'+l.version;
 expect(l.witness[0]).toEqual({from:1,to:2,color:1,amount:2});
 expect(l.witness[1]).toEqual({from:0,to:2,color:1,amount:1});
 expect(targets(key).three).toBe(4);
 for(const extra of [true,false]){
  const initial=[...l.initial,...(extra?[[]]:[])];
  expect(solveHint(initial,levelGoals(l),key,extra)).toEqual({status:'FOUND',nodes:0,path:l.witness});
  expect(won(replay(l,l.witness,extra).board)).toBe(true);
 }
});
