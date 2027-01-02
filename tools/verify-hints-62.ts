/**
 * node --import tsx tools/verify-hints-62.ts > hints-62.json
 *
 * Exercise the engine path used by the hint worker and its client. Stage and
 * tube numbers in the report are one-based. UI dispatch, billing and manual
 * deviations from the suggested path need separate integration tests.
 */
import assert from 'node:assert/strict';
import ids from '../src/core/campaign.json' with {type:'json'};
import {extraCount} from '../src/core/assist';
import {campaign,stageNumber} from '../src/core/campaign';
import {playerMoves} from '../src/core/goalStart';
import {HintRoute} from '../src/core/hintRoute';
import {solveHint} from '../src/core/hintSolver';
import {hasUnknown} from '../src/core/knowledge';
import {moveFor,won,type Move} from '../src/core/rules';
import {activeKey,attempt,fresh,goalFor,knowledgeFor,levelFor,levels,moved,seededRestart,validSave} from '../src/core/session';
import {positionKey} from '../src/core/solver';

function check(current:number,rank:number){
 const stage=rank+1;
 let state=seededRestart({...fresh(),current});
 const level=levelFor(state),key=activeKey(state),start=attempt(state);
 assert.equal(stageNumber(current),stage,'Displayed stage');
 assert.equal(rank<ids.length?ids[rank]:'water-'+(stage===101?105:stage===105?101:stage),level.id,'Campaign identity');
 assert.equal(playerMoves(start),0,'Setup must not count as a hint');
 const hidden=hasUnknown(knowledgeFor(state));
 assert.equal(hidden,!!level.hidden?.length,'Unexpected reveal at entry');

 const initial=solveHint(start.board,goalFor(state),key,extraCount(start));
 assert.equal(initial.status,'FOUND','No starting route');
 assert.equal(initial.nodes,0,'Missing prepared route from the actual entry board');
 const route=new HintRoute();
 assert.ok(initial.path.length&&route.set(start.board,goalFor(state),initial.path),'Invalid winning route');

 const seen=new Set<string>();
 const steps:string[]=[];
 let previous:Move|undefined,concealedSteps=0;
 for(const expected of initial.path){
  const a=attempt(state),rules=goalFor(state),view=knowledgeFor(state);
  const position=positionKey(a.board,rules);
  assert.ok(!seen.has(position),'Repeated position, including equivalent permutations of ordinary tubes');
  seen.add(position);
  assert.ok(!won(a.board,rules),'Advice continued past victory');
  const move=route.get(a.board,rules);
  assert.ok(move,'Missing follow-up');
  assert.deepEqual(move,expected);
  assert.deepEqual(moveFor(a.board,move.from,move.to,rules),move,'Illegal advice');
  assert.ok(!previous||move.from!==previous.to||move.to!==previous.from,'Immediate reversal');
  if(hasUnknown(view))concealedSteps++;
  if(view){
   for(const i of [move.from,move.to]){
    const top=view.ids[i].at(-1);
    if(a.board[i].length)assert.ok(top!==undefined&&view.known.includes(top),'Concealed top in advice');
   }
  }

  // Reload loses the cached suffix. A fresh worker must still be able to
  // prove the same continuation from the serialized state at each step.
  const snapshot=JSON.parse(JSON.stringify(state));
  assert.ok(validSave(snapshot),'Invalid intermediate save');
  const restored=attempt(snapshot);
  const again=solveHint(restored.board,goalFor(snapshot),activeKey(snapshot),extraCount(restored));
  assert.equal(again.status,'FOUND','No continuation after reload');
  assert.equal(again.nodes,0,'Missing prepared continuation');
  assert.deepEqual(again.path,initial.path.slice(steps.length),'Route changed after reload');

  state=moved(state,move);
  route.accepted(a.board,move,rules);
  steps.push(`${move.from+1}→${move.to+1}`);
  previous=move;
 }
 const final=attempt(state);
 assert.ok(won(final.board,goalFor(state))&&state.completed.includes(level.id),'Hints did not lead to victory');
 assert.ok(!route.get(final.board,goalFor(state)),'Stale hint after victory');
 assert.ok(!hasUnknown(knowledgeFor(state)),'Hidden units remain at victory');
 assert.equal(playerMoves(final),steps.length);
 assert.ok(validSave(state),'Invalid final save');
 return {stage,key,hidden,setup:start.setup??0,first:steps[0],moves:steps.length,concealedSteps,steps};
}

const stages:ReturnType<typeof check>[]=[];
const errors:{stage?:number;error:string}[]=[];
for(const [rank,current] of campaign.entries()){
 try{stages.push(check(current,rank));}
 catch(error){errors.push({stage:rank+1,error:error instanceof Error?error.message:String(error)});}
}
const hidden=stages.filter(s=>s.hidden);
if(ids.length!==100||levels.length!==500||campaign.length!==500||hidden.length!==67||hidden.filter(s=>s.stage<=100).length!==29)
 errors.push({error:'Expected all 500 stages, with 29 original and 38 new hidden-colour puzzles'});
const sum=(rows:typeof stages)=>rows.reduce((n,r)=>n+r.moves,0);
const summary={stages:campaign.length,passed:stages.length,hiddenPassed:hidden.length,
 moves:sum(stages),movesOnHiddenLevels:sum(hidden),
 movesWithUnknownLayers:hidden.reduce((n,r)=>n+r.concealedSteps,0)};
console.log(JSON.stringify({ok:errors.length===0,summary,errors,stages},null,2));
if(errors.length)process.exitCode=1;
