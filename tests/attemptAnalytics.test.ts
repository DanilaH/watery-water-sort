import {expect,test} from 'vitest';
import {campaign,migrateCampaign,stageNumber} from '../src/core/campaign';
import {lessonLevels} from '../src/core/lessons';
import {activeKey,attempt,enterLevel,fresh,levels,moved,seededRestart,undone} from '../src/core/session';
import {AttemptEntries,tutorialMilestones} from '../src/platform/attemptAnalytics';
import {guideAttempt} from './guide-fixtures';

test('a zero-move return, undo, changing boards and restart use the persisted attempt identity',()=>{
 const empty=fresh(),entries=new AttemptEntries(empty);
 expect(entries.opened(empty)).toBeUndefined();
 const s=seededRestart(empty);
 expect(entries.opened(s)).toBe('level_start');
 expect(entries.opened(s)).toBe('level_resume');
 expect(new AttemptEntries(s).opened(s)).toBe('level_resume');
 const back=undone(moved(s,levels[0].witness[0]));
 expect(entries.opened(back)).toBe('level_resume');
 const goal=enterLevel(back,campaign[3]);
 expect(entries.opened(goal)).toBe('level_start');
 expect(entries.opened(enterLevel(goal,s.current))).toBe('level_resume');
 const replay=seededRestart(back);
 expect(entries.opened(replay)).toBe('level_start');
 expect(entries.opened(replay)).toBe('level_resume');
});

test('legacy saves can resume without a revision marker and a won board does not resume',()=>{
 const s=guideAttempt('water-002@1'),entries=new AttemptEntries(s);
 expect(attempt(s).startedAtRevision).toBeUndefined();
 expect(entries.opened(s)).toBe('level_resume');
 const won=levels[0].witness.reduce(moved,seededRestart(fresh()));
 expect(new AttemptEntries(won).opened(won)).toBeUndefined();
 const replay=enterLevel(won,0);
 expect(replay.attempts[activeKey(replay)].history).toHaveLength(0);
 expect(new AttemptEntries(won).opened(replay)).toBe('level_start');
});

test('the first two and all contextual lessons are distinct milestones, including an out-of-order last lesson',()=>{
 expect(lessonLevels.map(stageNumber)).toEqual([1,2,3,4,6,9,14]);
 const completed:string[]=[];
 for(const current of campaign.slice(0,14)){
  completed.push(levels[current].id);
  const events=tutorialMilestones({...fresh(),current,completed},true);
  expect(events).toEqual(stageNumber(current)===2?['tutorial_first_two_complete']:stageNumber(current)===14?['tutorial_complete']:[]);
 }
 const missing=campaign[8],s={...fresh(),current:campaign[13],completed:completed.filter(id=>id!==levels[missing].id)};
 expect(tutorialMilestones(s,true)).toEqual([]);
 expect(tutorialMilestones({...s,current:missing,completed:lessonLevels.map(i=>levels[i].id)},true)).toEqual(['tutorial_complete']);
});

test('upgrading a completed profile, replays and unrelated new victories never re-emit tutorial milestones',()=>{
 const completed=campaign.slice(0,14).map(i=>levels[i].id);
 const s=migrateCampaign({...fresh(),campaignVersion:2,current:campaign[13],completed});
 for(const current of lessonLevels)expect(tutorialMilestones({...s,current},false)).toEqual([]);
 expect(tutorialMilestones({...s,current:campaign[14],completed:[...completed,levels[campaign[14]].id]},true)).toEqual([]);
});
