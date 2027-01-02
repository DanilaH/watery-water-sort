import {campaign} from '../core/campaign';
import {lessonLevels} from '../core/lessons';
import {won} from '../core/rules';
import {activeKey,goalFor,levels,type Save} from '../core/session';

// A persisted attempt has already started, even after undo or an exit on
// move zero. Remember only its identity, never boards or a second disk flag.
export class AttemptEntries {
 private seen=new Map<string,number|undefined>();
 constructor(s:Save){
  for(const [key,a] of Object.entries(s.attempts))this.seen.set(key,a.startedAtRevision);
 }
 opened(s:Save){
  const key=activeKey(s),a=s.attempts[key];
  if(!a||won(a.board,goalFor(s)))return;
  const resumed=this.seen.has(key)&&this.seen.get(key)===a.startedAtRevision;
  this.seen.set(key,a.startedAtRevision);
  return resumed?'level_resume':'level_start';
 }
}

// Only evaluate a milestone on the first committed victory for a member.
// Migrating an old completion list and replaying a board never backfill events.
const firstPair=campaign.slice(0,2);
export function tutorialMilestones(s:Save,first:boolean){
 const events:('tutorial_first_two_complete'|'tutorial_complete')[]=[];
 if(!first)return events;
 const reached=(indices:number[])=>indices.includes(s.current)&&indices.every(i=>s.completed.includes(levels[i].id));
 if(reached(firstPair))events.push('tutorial_first_two_complete');
 if(reached(lessonLevels))events.push('tutorial_complete');
 return events;
}
