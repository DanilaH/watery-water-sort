import {lastItem} from '../compat';
import {extraCount} from './assist';
import seededRoutes from './goalStartRoutes.json' with {type:'json'};
import type {RecoveryPlan, RecoverySource} from './recovery';
import {moves, transition, won, type Board, type Goals, type Move} from './rules';
import {activeKey, attempt, goalFor, levelFor, levelGoals, replay} from './session';
import {solve} from './solver';

const same=(a: Move,b: Move)=>a.from===b.from&&a.to===b.to&&a.amount===b.amount&&a.color===b.color;

/** The first move is already offered by recovery. Only extend that help while
 * the next choice really can lose. Exhausting the worker budget proves nothing. */
function riskyChoices(board:Board,rules:Goals|undefined,path:Move[],end:number){
 let count=0;
 while(count<2&&path[count+1]&&performance.now()<end){
  ({board,rules}=transition(board,path[count],rules));
  const trap=moves(board,rules).some(m=>{
   if(same(m,path[count+1])||performance.now()>=end)return false;
   const next=transition(board,m,rules);
   return solve(next.board,128,end-performance.now(),next.rules).status==='UNSOLVABLE';
  });
  if(!trap)break;
  count++;
 }
 return count;
}

/** Worker only. Called for a confirmed dead end. Every answer includes a winning path,
 * even when the search exhausts its budget before reaching the nearest safe position. */
export function findRecovery(s: RecoverySource,maxMs=700): RecoveryPlan | null {
 const end=performance.now()+Math.max(0,Math.min(maxMs,1200));
 const a=attempt(s), level=levelFor(s), key=activeKey(s), shuffle=lastItem(a.shuffles);
 const floor=shuffle?.at??a.setup??0;
 if(a.history.length<=floor||won(a.board,goalFor(s)))return null;

 // A validated shuffle has its own witness. Older unseeded attempts still start at
 // the level's original board. Later empty tubes don't invalidate either route.
 const witness=shuffle?.path??(a.setup?(seededRoutes as Record<string,Move[]>)[key]:level.witness);
 if(!witness?.length)return null;
 let safe=floor;
 while(safe<a.history.length&&safe-floor<witness.length&&same(a.history[safe],witness[safe-floor]))safe++;
 if(safe===a.history.length||safe-floor===witness.length)return null;
 let path=witness.slice(safe-floor);

 // Try a single Undo first. Between shuffles an earlier prefix can always replay a
 // later one. Search that interval, keeping the best proof even on UNKNOWN.
 let high=a.history.length-1, probe=high;
 while(safe<high&&performance.now()<end){
  const prefix=replay(level,a.history.slice(0,probe),extraCount(a),a.shuffles);
  const remaining=end-performance.now();
  if(remaining<=0)break;
  const result=solve(prefix.board,35000,Math.min(180,remaining),levelGoals(level,prefix.thawed));
  if(result.status==='FOUND'&&result.path.length&&result.path.length<=512){
   safe=probe;
   path=result.path;
  }else high=probe-1;
  probe=Math.ceil((safe+high)/2);
 }
 const plan:RecoveryPlan={key,revision:s.revision,source:JSON.stringify(a),steps:a.history.length-safe,path};
 if(!level.hidden&&path.length>1&&performance.now()<end){
  const restored=replay(level,a.history.slice(0,safe),extraCount(a),a.shuffles);
  plan.followUps=riskyChoices(restored.board,levelGoals(level,restored.thawed),path,Math.min(end,performance.now()+160));
 }
 return plan;
}
