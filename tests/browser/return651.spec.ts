import {test,expect,type Page} from '@playwright/test';
import {campaign,campaign64,stageNumber} from '../../src/core/campaign';
import {settleEconomy} from '../../src/core/economy';
import {enterLevel,fresh,levels,moved,attempt,type Save} from '../../src/core/session';
import type {GameEvent} from '../../src/platform/analytics';
import {finishSeeded} from './navigation';

test.use({viewport:{width:320,height:480},reducedMotion:'reduce'});
const saved=(p:Page):Promise<Save>=>p.evaluate(()=>JSON.parse(localStorage.getItem('water-sort-v1')!));
async function seed(page:Page,s:Save){
 s.settings.sound=false;
 await page.addInitScript(s=>{
  if(!localStorage.getItem('water-sort-v1'))localStorage.setItem('water-sort-v1',JSON.stringify(s));
 },settleEconomy(s));
 await page.goto('/');
}
function previous17(win:boolean){
 let s:Save={...fresh(),current:campaign64[16],campaignVersion:2,completed:campaign64.slice(0,16).map(i=>levels[i].id)};
 for(const m of levels[s.current].witness.slice(0,win?undefined:-1))s=moved(s,m);
 return s;
}

test('return from a saved victory after reordering shows the first gap, map and CTA agree',async({page})=>{
 const old=previous17(true);
 expect(stageNumber(old.current)).toBe(27);
 await seed(page,old);
 const play=page.locator('#home-play');
 await expect(play).toHaveText('Играть · уровень 16');
 await expect(page.locator('#home-summary')).toHaveText('Пройдено 17 из 500');
 await expect(page.locator('#home-order-note')).toBeVisible();
 const before=await saved(page);
 await page.locator('#home-levels').click();
 await expect(page.locator('.levels [aria-current=step]')).toHaveAccessibleName(/^Уровень 16(,|$)/);
 await page.locator('.dialog-close').click();
 await play.evaluate((b:HTMLButtonElement)=>{b.click();b.click();});
 await expect(page.locator('#level-title')).toHaveText('Уровень 16');
 const after=await saved(page);
 expect(after.completed).toEqual(before.completed);
 expect(after.best).toEqual(before.best);
 expect(after.wallet).toEqual(before.wallet);
 expect(after.attempts).toMatchObject(before.attempts);
 await page.reload();
 await expect(play).toHaveText('Продолжить');
 await expect(page.locator('#home-summary')).toHaveText('Уровень 16');
 await expect(page.locator('#home-order-note')).toBeHidden();
});

test('finishing an old open board names the actual destination on the victory button',async({page})=>{
 const s=previous17(false);
 await seed(page,s);
 await page.locator('#home-play').click();
 await expect(page.locator('#level-title')).toHaveText('Уровень 27');
 await finishSeeded(page,levels[s.current].witness.at(-1)!);
 const next=page.locator('#continue');
 await expect(next).toHaveText('К уровню 16');
 for(const [width,height] of [[320,480],[568,320],[390,844]]){
  await page.setViewportSize({width,height});
  await expect.poll(()=>next.evaluate(b=>{
   const range=document.createRange();range.selectNodeContents(b);
   const text=range.getBoundingClientRect(),box=b.getBoundingClientRect();
   return text.left>=box.left+2&&text.right<=box.right-2&&text.top>=box.top&&text.bottom<=box.bottom;
  })).toBe(true);
 }
 await next.click();
 await expect(page.locator('#level-title')).toHaveText('Уровень 16');
 expect((await saved(page)).completed).toHaveLength(17);
});

test('quota failure keeps the paid victory, retry restores the previous unfinished board',async({page})=>{
 const s=moved(enterLevel({...fresh(),completed:[levels[0].id]},1),levels[1].witness[0]);
 let win=enterLevel(s,0);
 for(const m of levels[0].witness)win=moved(win,m);
 await seed(page,win);
 const play=page.locator('#home-play');
 await expect(play).toHaveText('Играть · уровень 2');
 const before=await saved(page);
 await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError');};});
 await play.click();await expect(page.locator('#home-error')).toContainText('Изменение не принято');
 await expect(play).toBeVisible();
 expect(await saved(page)).toEqual(before);
 await page.reload();await play.click();
 await expect(page.locator('#level-title')).toHaveText('Уровень 2');
 const after=await saved(page);
 expect(attempt(after)).toEqual(attempt(s));
 expect(after.wallet).toEqual(before.wallet);
});

test('process death while showing the first eligible ad never replays it or the reward',async({page})=>{
 await page.route('**/src/platform/ads.ts',r=>r.fulfill({contentType:'application/javascript',body:`export class Ads{native=true;prepare(){}banner(){}show(){sessionStorage.shows=String(Number(sessionStorage.shows||0)+1);return new Promise(()=>{})}}`}));
 await page.route('**/src/main.ts',async route=>{
  const response=await route.fetch();
  await route.fulfill({response,body:(await response.text())+'\nwindow.events651=analytics.recent;'});
 });
 let s:Save={...fresh(),current:campaign[4],completed:campaign.slice(0,4).map(i=>levels[i].id)};
 const path=levels[s.current].witness;
 for(const m of path.slice(0,-1))s=moved(s,m);
 await seed(page,s);await page.locator('#home-play').click();
 await finishSeeded(page,path.at(-1)!);await page.locator('#continue').click();
 await expect.poll(()=>page.evaluate(()=>sessionStorage.shows)).toBe('1');
 const before=await saved(page);
 await page.reload();
 const play=page.locator('#home-play');await expect(play).toHaveText('Играть · уровень 6');
 await play.evaluate((b:HTMLButtonElement)=>{b.click();b.click();});
 await expect(page.locator('#level-title')).toHaveText('Уровень 6');
 expect(await page.evaluate(()=>sessionStorage.shows)).toBe('1');
 expect((await saved(page)).wallet).toEqual(before.wallet);
 const events=await page.evaluate(()=>(window as Window & {events651?:GameEvent[]}).events651??[]);
 expect(events.filter(e=>e.name.startsWith('level_')).map(e=>[e.name,e.data.stage])).toEqual([['level_start',6]]);
 const transitions=events.filter(e=>e.name.startsWith('next_'));
 expect(transitions.map(e=>e.name)).toEqual(['next_input','next_tap','next_decision','next_open']);
 expect(new Set(transitions.map(e=>e.data.transition_id)).size).toBe(1);
 expect(transitions.at(-1)?.data).toMatchObject({source_stage:5,destination:'6'});
});
