import {test,expect,type Page} from '@playwright/test';
import {campaign} from '../../src/core/campaign';
import {enterLevel,fresh,levels,moved,type Save} from '../../src/core/session';
import type {GameEvent} from '../../src/platform/analytics';
import {home48,reloadGame,restart48,startGame} from './navigation';

test.use({viewport:{width:360,height:720},reducedMotion:'reduce'});
test.beforeEach(async({page})=>{
 await page.route(url=>url.pathname==='/src/main.ts',async route=>{
  const response=await route.fetch();
  await route.fulfill({response,body:(await response.text())+'\nwindow.attemptEvents=analytics.recent;'});
 });
});
const events=(page:Page)=>page.evaluate(()=>(window as Window & {attemptEvents?:GameEvent[]}).attemptEvents??[]);
const entries=async(page:Page)=>(await events(page)).filter(e=>e.name==='level_start'||e.name==='level_resume');
const milestones=async(page:Page)=>(await events(page)).filter(e=>e.name.startsWith('tutorial_')).map(e=>[e.name,e.data.stage]);
async function seed(page:Page,s:Save){
 s.settings.sound=false;s.settings.fast=true;
 await page.addInitScript(s=>{
  if(!localStorage.getItem('water-sort-v1'))localStorage.setItem('water-sort-v1',JSON.stringify(s));
 },s);
}

test('returning before a move across home and reload resumes the same attempt, restart creates a new one',async({page})=>{
 await page.addInitScript(()=>{
  const set=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value){
   if(key.startsWith('water-select:'))throw new DOMException('Unavailable','QuotaExceededError');
   set.call(this,key,value);
  };
 });
 await startGame(page);
 const first=(await entries(page))[0];
 expect(first.name).toBe('level_start');
 expect(first.data.attempt_id).toBeTruthy();
 await home48(page);
 await page.locator('#home-play').click();
 expect((await entries(page)).map(e=>e.name)).toEqual(['level_start','level_resume']);
 await reloadGame(page);
 const after=await entries(page);
 expect(after).toHaveLength(1);
 expect(after[0]).toMatchObject({name:'level_resume',data:{attempt_id:first.data.attempt_id,moves:0}});
 const m=levels[0].witness[0];
 for(const i of [m.from,m.to])await page.locator('.accessible-field button').nth(i).press('Enter');
 await expect(page.locator('#hint')).toBeEnabled();
 expect((await events(page)).filter(e=>e.name==='attempt_first_move')).toHaveLength(1);
 await restart48(page);
 await page.getByRole('button',{name:'Начать заново',exact:true}).click();
 const last=(await entries(page)).at(-1)!;
 expect(last.name).toBe('level_start');
 expect(last.data.attempt_id).not.toBe(first.data.attempt_id);
});

for(const [stage,event] of [[2,'tutorial_first_two_complete'],[14,'tutorial_complete']] as const){
 test('committing the last pour at stage '+stage+' reports only '+event+' and returning to the result does not replay it',async({page})=>{
  const current=campaign[stage-1],path=levels[current].witness;
  let s=enterLevel({...fresh(),completed:campaign.slice(0,stage-1).map(i=>levels[i].id)},current);
  for(const m of path.slice(0,-1))s=moved(s,m);
  await seed(page,s);
  await startGame(page);
  await expect(page.locator('#hint')).toBeEnabled();
  expect(await milestones(page)).toEqual([]);
  const last=path.at(-1)!;
  for(const i of [last.from,last.to])await page.locator('.accessible-field button').nth(i).press('Enter');
  await expect(page.locator('#continue')).toBeVisible();
  expect(await milestones(page)).toEqual([[event,stage]]);
  await reloadGame(page);
  expect(await milestones(page)).toEqual([]);
  expect((await entries(page)).filter(e=>e.data.stage===stage)).toEqual([]);
 });
}
