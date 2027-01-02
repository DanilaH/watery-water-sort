import {cloneData, lastItem} from '../compat';
import {extraCount} from './assist';
import {HintRoute} from './hintRoute';
import {won, type Move} from './rules';
import {activeKey, attempt, goalFor, levelFor, playerDidMove, replay, type Save} from './session';

export type RecoverySource = Pick<Save, 'current' | 'attempts' | 'revision'>;
export type RecoveryPlan = {
 key: string;
 revision: number;
 /** Local snapshot for stale-result rejection. Never include it in telemetry. */
 source: string;
 steps: number;
 path: Move[];
 /** Consecutive decisions with a proven losing alternative after the free hint. */
 followUps?: number;
};

/** A single transaction, equivalent to Undo for each pour. No inventory or record rollback. */
export function applyRecovery(s: Save, plan: RecoveryPlan): Save | null {
 const key=activeKey(s), a=attempt(s);
 if(!plan||plan.key!==key||plan.revision!==s.revision||plan.source!==JSON.stringify(a))return null;
 const stop=a.history.length-plan.steps;
 // A shuffle is itself a proved checkpoint. Never undo it or a prepared goal prefix.
 const floor=lastItem(a.shuffles)?.at??a.setup??0;
 if(!Number.isSafeInteger(plan.steps)||plan.steps<1||stop<floor||won(a.board,goalFor(s)))return null;
 if(!Array.isArray(plan.path)||!plan.path.length||plan.path.length>512)return null;
 try{
  const result=replay(levelFor(s),a.history.slice(0,stop),extraCount(a),a.shuffles);
  if(a.setup!==undefined)result.setup=a.setup;
  result.startedAtRevision=a.startedAtRevision;
  result.madeMove=a.madeMove??playerDidMove(a);
  if(a.madeColor)result.madeColor=true;
  // Undo must not hide a colour the player has already discovered.
  if(a.known)result.known=[...new Set([...a.known,...(result.known??[])])].sort((a,b)=>a-b);
  const next=cloneData(s);
  next.attempts[key]=result;
  if(!new HintRoute().set(result.board,goalFor(next),plan.path))return null;
  next.revision++;
  return next;
 }catch{return null;}
}
