import {test,expect} from 'vitest';
import audit from '../docs/audits/campaign-500/mastery.json';
import {activeKey,attempt,fresh,levelFor,levels,moved,replay,startLatest,validSave,versionsOf,levelGoals} from '../src/core/session';
import {settleEconomy} from '../src/core/economy';
import {targets} from '../src/core/ratings';
import {iceOpen,moveFor,transition,moves,type Board,type Goals} from '../src/core/rules';
import {positionKey,solve} from '../src/core/solver';
import {solveHint} from '../src/core/hintSolver';

function firstThaw(start:Board,g:Goals|undefined){
 const queue:[Board,number][]=[[start,0]],seen=new Set([positionKey(start,g)]);
 for(let i=0;i<queue.length;i++){
  const [b,d]=queue[i];
  for(const m of moves(b,g)){const next=transition(b,m,g);if(iceOpen(next.rules))return d+1;
   const k=positionKey(next.board,g);if(!seen.has(k)){seen.add(k);queue.push([next.board,d+1]);}
  }
 }return null;
}

test('the authored choices work under the actual rules, including misleading colours and alternative hidden assignments',()=>{
 for(const a of audit){
  const l=levels[a.stage-1],g=levelGoals(l),p=l.witness;expect(l.version).toBe(2);
  if(l.ice!==undefined){
   expect(firstThaw(l.initial,g)).toBe(a.minToThaw);let b=l.initial,rules=g,thaw=0;
   for(const [j,m] of p.entries()){const n=transition(b,m,rules);if(iceOpen(n.rules)&&!iceOpen(rules)){thaw=j+1;if(l.goal)expect(m.to).toBe(l.goal.index);}b=n.board;rules=n.rules;}
   expect(thaw).toBe(a.routeThaw);if(l.mini!==undefined)expect(p.slice(0,thaw).some(m=>m.to===l.mini)).toBe(true);
   expect(p.findIndex(m=>m.to===l.ice)+1).toBe(a.firstIceUse);
   if(a.deadOpening){const [from,to]=a.deadOpening;const m=moveFor(l.initial,from,to,g)!;expect(m.color).not.toBe(p[0].color);expect(m.to).toBe(l.mini);const alt=transition(l.initial,m,g);expect(iceOpen(alt.rules)).toBe(false);expect(firstThaw(alt.board,alt.rules)).toBeNull();}
  }
  if(a.parkMove){const m=p[a.parkMove-1],feed=p[a.parkMove];expect(m.to).toBe(l.mini);expect(feed.from).toBe(m.from);expect((l.goals??[l.goal!]).some(t=>t.index===feed.to)).toBe(true);}
  if(l.hidden){const first=p[0],masks=l.hidden,b=structuredClone(l.initial),[a,z]=masks;
   expect(first.to).toBe(l.mini);expect(first.from).toBe(a.index);expect(b[a.index].length-first.amount-1).toBe(a.layers[0]);
   [b[a.index][a.layers[0]],b[z.index][z.layers[0]]]=[b[z.index][z.layers[0]],b[a.index][a.layers[0]]];
   const alt=transition(b,first,g);expect(solve(alt.board,200000,1500,alt.rules).status).toBe('FOUND');
  }
 }
});
test('a saved stage 500 from the first bank keeps its old board, routes, stars and payout; replay opens revision 2',()=>{
 const current=499,[now,old]=versionsOf(levels[current].id),key=old.id+'@'+old.version;
 const partial=replay(old,old.witness.slice(0,3),false);
 let s={...fresh(),current,attempts:{[key]:partial}};
 s=JSON.parse(JSON.stringify(s));expect(validSave(s)).toBe(true);expect(levelFor(s)).toBe(old);
 expect(solveHint(attempt(s).board,levelGoals(old),key).status).toBe('FOUND');
 for(const m of old.witness.slice(3))s=moved(s,m);s=settleEconomy(s);
 expect(s.wallet!.coins).toBe(30);expect(targets(key).three).toBe(old.witness.length);
 s=startLatest(s);expect(activeKey(s)).toBe(now.id+'@2');expect(s.best![key].history).toEqual(old.witness);
 for(const m of now.witness)s=moved(s,m);expect(validSave(s)).toBe(true);expect(settleEconomy(s).wallet!.coins).toBe(30);
});
