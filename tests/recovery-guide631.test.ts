import {expect,test} from 'vitest';
import {guideAttempt} from './guide-fixtures';
import {HintRoute} from '../src/core/hintRoute';
import {applyRecovery} from '../src/core/recovery';
import {findRecovery} from '../src/core/recoverySearch';
import {moveFor,moves,transition} from '../src/core/rules';
import {attempt,goalFor,moved,type Save} from '../src/core/session';
import {solve} from '../src/core/solver';
import {recoveryGuide} from '../src/game/fieldGuide';

function dead(stage:number|string,...sequence:[number,number][]){
 let s=guideAttempt(stage);
 for(const [from,to] of sequence)s=moved(s,moveFor(attempt(s).board,from-1,to-1,goalFor(s))!);
 return s;
}
function restore(s:Save){
 const plan=findRecovery(s)!;
 const start=applyRecovery(s,plan)!;
 const route=new HintRoute();
 expect(route.set(attempt(start).board,goalFor(start),plan.path,plan.followUps)).toBe(true);
 return {start,plan,route};
}

test('on a saved 0.64 fork, there are precisely two extra pointers on the verified path',()=>{
 const {start,plan,route}=restore(dead('water-005@3',[1,5]));
 expect(plan.followUps).toBe(2);
 expect(route.guide(attempt(start).board)).toBeUndefined();
 let s=start;
 for(const [i,move] of plan.path.slice(0,4).entries()){
  const {board}=attempt(s);
  if(i===1||i===2){
   const tip=route.guide(board)!;
   expect(tip).toEqual(move);
   expect(moves(board).some(m=>solve(transition(board,m).board).status==='UNSOLVABLE')).toBe(true);
   expect(recoveryGuide(s,tip,null)).toMatchObject({arrow:tip.from});
   expect(recoveryGuide(s,tip,tip.from)).toMatchObject({arrow:tip.to});
   if(i===1){
    expect([tip.from,tip.to]).toEqual([0,1]);
    expect(recoveryGuide(s,tip,null)?.text).toContain('голубой');
   }
  }else expect(route.guide(board)).toBeUndefined();
  route.accepted(board,move);
  s=moved(s,move);
 }
 expect(s.wallet).toEqual(start.wallet);
});

test('a single exit, a timeout and masked colours never trigger extra advice',()=>{
 expect(findRecovery(dead(3,[2,4]))?.followUps).toBe(0);
 expect(findRecovery(dead('water-005@3',[3,5]),0)?.followUps).toBeUndefined();
 const {plan,start,route}=restore(dead(15,[1,6]));
 expect(plan.followUps).toBeUndefined();
 expect(recoveryGuide(start,plan.path[0],null)).toBeUndefined();
 route.accepted(attempt(start).board,plan.path[0]);
 expect(route.guide(attempt(moved(start,plan.path[0])).board)).toBeUndefined();
});

test('letting go preserves the verified route, a different move invalidates it',()=>{
 for(const cancel of [false,true]){
  const {plan,start,route}=restore(dead('water-005@3',[4,5]));
  route.accepted(attempt(start).board,plan.path[0]);
  const next=attempt(moved(start,plan.path[0])).board;
  expect(route.guide([...next,[]])).toBeUndefined();
  expect(route.guide(next)).toEqual(plan.path[1]);
  if(cancel)route.stopGuide();
  else route.accepted(next,moveFor(next,2,1)!);
  expect(route.guide(next)).toBeUndefined();
  expect(route.get(next)).toEqual(cancel?plan.path[1]:undefined);
 }
});
