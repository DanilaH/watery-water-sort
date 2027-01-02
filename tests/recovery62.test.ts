import {expect, test} from 'vitest';
import {playerMoves} from '../src/core/goalStart';
import {findRecovery} from '../src/core/recoverySearch';
import {applyRecovery} from '../src/core/recovery';
import {moveFor, moves, won} from '../src/core/rules';
import {
 activeKey, attempt, enterLevel, fresh, goalFor, grantExtra, levelByKey, moved, replay,
 reshuffled, undone, validSave, type Save
} from '../src/core/session';
import {solve} from '../src/core/solver';

// These branches refer to specific tube layouts, irrespective of map order.
const start=(number:number,revision?:number)=>{
 const state=enterLevel(fresh(),number-1);
 if(revision!==undefined){
  const key='water-'+String(number).padStart(3,'0')+'@'+revision;
  state.attempts={[key]:replay(levelByKey(key)!,[],false)};
 }
 return state;
};
function pour(s: Save,from: number,to: number){
 return moved(s,moveFor(attempt(s).board,from-1,to-1,goalFor(s))!);
}

function recover(s: Save,steps: number,maxMs?: number){
 expect(validSave(s)).toBe(true);
 expect(solve(attempt(s).board,10000,500,goalFor(s)).status).toBe('UNSOLVABLE');
 const before=structuredClone(s);
 const plan=findRecovery({current:s.current,revision:s.revision,attempts:{[activeKey(s)]:attempt(s)}},maxMs);
 expect(plan?.steps).toBe(steps);
 const next=applyRecovery(s,structuredClone(plan!))!;
 expect(s).toEqual(before);
 expect(next).not.toBeNull();
 let ordinary=s;
 for(let i=0;i<steps;i++)ordinary=undone(ordinary);
 expect(next).toEqual({...ordinary,revision:s.revision+1});
 expect(validSave(JSON.parse(JSON.stringify(next)))).toBe(true);
 const win=plan!.path.reduce(moved,next);
 expect(won(attempt(win).board,goalFor(win))).toBe(true);
 expect(applyRecovery(next,plan!)).toBeNull();
 return next;
}

test('recovery rewinds the full dead branch on 003 and both editions of 005 even with legal pours',()=>{
 for(const [s,from,to,from2,to2,remaining] of [
  [start(3),2,4,3,2,2],
  [start(5,3),1,5,2,1,2],
  [start(5),3,5,4,5,1],
 ] as const){
  const first=pour(s,from,to);
  expect(moves(attempt(first).board,goalFor(first))).toHaveLength(remaining);
  recover(first,1);
  const next=recover(pour(first,from2,to2),2);
  expect(playerMoves(attempt(next))).toBe(0);
  expect(attempt(next).madeMove).toBe(true);
 }
});

test('the closest solvable prefix can be off the authored path and survives a two-step rollback',()=>{
 const safe=pour(pour(start(14),4,1),5,1);
 const stuck=pour(pour(safe,4,5),2,4);
 const next=recover(stuck,2);
 expect(attempt(next).history).toEqual(attempt(safe).history);
 expect(playerMoves(attempt(recover(stuck,4,0)))).toBe(0);
});

test('puzzles 036 and 037 retain learned colours, the existing hint balance and the journal of receipts',()=>{
 for(const stage of [36,37]){
  const stuck=pour(start(stage),1,6);
  Object.assign(stuck.wallet!,{hints:0,tubes:0,coins:42,receipts:['earned']});
  expect(attempt(stuck).known).toEqual([1]);
  const next=recover(stuck,1);
  expect(attempt(next).known).toEqual([1]);
  expect(next.wallet).toEqual(stuck.wallet);
 }
});

test('zero search budget still restores a proven checkpoint on the original historical board',()=>{
 const s=start(8), key='water-008@1';
 expect(activeKey(s)).not.toBe(key);
 s.attempts={[key]:replay(levelByKey(key)!,[],false)};
 const stuck=pour(pour(s,2,7),3,8);
 expect(activeKey(recover(stuck,1))).toBe(key);
 expect(activeKey(recover(stuck,2,0))).toBe(key);
});

test('the last paid shuffle remains the fallback checkpoint and never grants another shuffle',()=>{
 const s=start(3);
 s.wallet!.shuffles=0;
 const shuffled=reshuffled(s,{
  at:0,board:[[0,1,0,0],[0,2,1,2],[1,1,2,2],[]],ids:[[17,3,1,11],[16,18,19,0],[10,9,8,2],[]],
  path:[{from:2,to:3,color:2,amount:2},{from:1,to:3,color:2,amount:1},
   {from:2,to:1,color:1,amount:1},{from:1,to:2,color:1,amount:2},
   {from:3,to:1,color:2,amount:2},{from:1,to:3,color:2,amount:3},
   {from:0,to:1,color:0,amount:2},{from:2,to:0,color:1,amount:2},
   {from:0,to:2,color:1,amount:3},{from:1,to:0,color:0,amount:3}]
 });
 const stuck=pour(shuffled,1,4);
 const next=recover(stuck,1,0);
 expect(attempt(next).board).toEqual(attempt(shuffled).board);
 expect(next.wallet!.shuffles).toBe(0);
 expect(findRecovery(next)).toBeNull();
});

test('the checkpoint preserves an extra tube and the ice rules belonging to the restored board',()=>{
 const s=start(9);
 const extra=grantExtra(s,activeKey(s));
 const next=recover(pour(pour(extra,3,6),3,7),1);
 expect(attempt(next).extra).toBe(true);
 expect(attempt(next).board).toHaveLength(attempt(extra).board.length);
 expect(attempt(recover(pour(start(31),3,8),1)).thawed).toBe(false);
});

test('a prepared receiver cannot be emptied by recovery even if the worker asks to undo setup',()=>{
 const s=start(13);
 expect(attempt(s).setup).toBe(1);
 expect(findRecovery(s)).toBeNull();
 // Exercise just the seeded fallback on a deviation, irrespective of how a caller detected a stall.
 const deviation=pour(s,2,3);
 const plan=findRecovery(deviation,0)!;
 const next=applyRecovery(deviation,plan)!;
 expect(attempt(next).board).toEqual(attempt(s).board);
 expect(playerMoves(attempt(next))).toBe(0);
 expect(applyRecovery(deviation,{...plan,steps:2})).toBeNull();
});

test('a stale response, substituted history or invalid proof cannot change the active attempt',()=>{
 const s=pour(start(3),2,4);
 const plan=findRecovery(s)!;
 const other=pour(start(3),1,4);
 expect(other.revision).toBe(s.revision);
 expect(applyRecovery(other,plan)).toBeNull();
 expect(applyRecovery({...s,revision:s.revision+1},plan)).toBeNull();
 expect(applyRecovery(s,{...plan,key:'water-003@1'})).toBeNull();
 for(const steps of [-1,0,1.5,2,Infinity])expect(applyRecovery(s,{...plan,steps})).toBeNull();
 for(const path of [[],plan.path.slice(0,1),[...plan.path,{from:0,to:0,color:1,amount:1}]]){
  expect(applyRecovery(s,{...plan,path})).toBeNull();
 }
});
