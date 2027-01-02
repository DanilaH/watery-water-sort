import {expect,test} from 'vitest';
import {campaign,campaign64,migrateCampaign} from '../src/core/campaign';
import {fresh,levels} from '../src/core/session';
import {crossedFrontier} from '../src/game/OrderNotice';

const ids=(indices:number[])=>indices.map(i=>levels[i].id);

test('normal returns and replays never show an order notice, even at 500 wins',()=>{
 const completed:string[]=[];
 for(const current of campaign){
  expect(crossedFrontier({current,completed})).toBe(false);
  completed.push(levels[current].id);
  expect(crossedFrontier({current,completed})).toBe(false);
  expect(crossedFrontier({current:campaign[0],completed})).toBe(false);
 }
});

test('explain an actual inversion even if 0.65 already saved the migrated state',()=>{
 for(const campaignVersion of [1,2] as const){
  const before={...fresh(),campaignVersion,completed:ids(campaign64.slice(0,17)),current:campaign64[16]};
  const up=migrateCampaign(before);
  expect(crossedFrontier(up)).toBe(true);
  expect(crossedFrontier({...up,current:campaign[15]})).toBe(true);
  expect(crossedFrontier({...up,current:campaign[0]})).toBe(true);
 }
});

test('the first eight wins alone are unchanged, but their old next puzzle moved',()=>{
 const completed=ids(campaign.slice(0,8));
 expect(crossedFrontier({current:campaign[7],completed})).toBe(false);
 expect(crossedFrontier({current:campaign[8],completed})).toBe(false);
 expect(crossedFrontier({current:campaign64[8],completed})).toBe(true);
 expect(crossedFrontier({current:campaign[44],completed})).toBe(false);
});

test('all 500 old frontiers announce only newly crossed wins or a displaced unfinished game',()=>{
 const completed:string[]=[];
 for(const current of campaign64){
  const before=completed.length;
  const hasGap=campaign.slice(0,before).some(i=>!completed.includes(levels[i].id));
  expect(crossedFrontier({current,completed})).toBe(hasGap||current!==campaign[before]);
  completed.push(levels[current].id);
  const displaced=campaign.slice(0,completed.length).some(i=>!completed.includes(levels[i].id));
  expect(crossedFrontier({current,completed})).toBe(displaced);
 }
});
