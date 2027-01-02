import {test,expect,type Page} from '@playwright/test';
import {attempt,fresh,levelKey,levels,moved,type Save} from '../../src/core/session';
import type {GameEvent} from '../../src/platform/analytics';
import {finishSeeded,levelButton,startGame,reloadGame} from './navigation';

const saved=(page:Page):Promise<Save>=>page.evaluate(()=>JSON.parse(localStorage.getItem('water-sort-v1')!));

async function play(page:Page,index:number,count=levels[index].witness.length){
 await expect(page.locator('#level-title')).toHaveText('Уровень '+(index+1));
 const tubes=page.locator('.accessible-field button');
 for(const {from,to} of levels[index].witness.slice(0,count)){
  await tubes.nth(from).press('Enter');
  await tubes.nth(to).press('Enter');
  await expect(page.locator('body')).not.toHaveClass(/pouring/);
 }
}

test('Next after replaying level 1 resumes the three saved moves of level 2, including Undo',async({page})=>{
 test.slow();
 await page.setViewportSize({width:390,height:844});
 await page.emulateMedia({reducedMotion:'reduce'});
 await startGame(page);
 await play(page,0);
 await page.locator('#continue').click();
 await play(page,1,3);
 const before=await saved(page);
 expect(attempt(before).history).toHaveLength(3);
 await page.reload();
 await page.locator('#home-levels').click();
 await levelButton(page,0).click();
 await play(page,0);
 await page.locator('#continue').click();
 await expect(page.locator('#level-title')).toHaveText('Уровень 2');
 await expect(page.locator('#moves')).toHaveText('Ходов: 3');
 const after=await saved(page);
 expect(attempt(after)).toEqual(attempt(before));
 expect(after.wallet).toEqual(before.wallet);
 expect(after.best).toEqual(before.best);
 await reloadGame(page);
 await page.locator('#undo').click();
 await expect(page.locator('#moves')).toHaveText('Ходов: 2');
 expect((await saved(page)).attempts[levelKey(1)].history).toEqual(attempt(before).history.slice(0,2));
});

test('a failed Next preserves the win and emits no departure before a successful retry',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const beforeWin=levels[0].witness.slice(0,-1).reduce((s,m)=>moved(s,m),fresh());
 await page.addInitScript(s=>localStorage.setItem('water-sort-v1',JSON.stringify(s)),beforeWin);
 await page.route('**/src/main.ts',async route=>{
  const response=await route.fetch();
  await route.fulfill({response,body:(await response.text())+'\nwindow.saveEvents=analytics.recent;'});
 });
 const events=():Promise<GameEvent[]>=>page.evaluate(()=>(window as any).saveEvents);
 await startGame(page);await finishSeeded(page,levels[0].witness.at(-1)!);
 const win=await saved(page);expect(win.wallet!.coins).toBe(30);expect(win.completed).toEqual([levels[0].id]);
 await page.evaluate(()=>{
  const write=Storage.prototype.setItem;
  Storage.prototype.setItem=function(k,v){
   if(k==='water-sort-v1'){Storage.prototype.setItem=write;throw new DOMException('Full','QuotaExceededError');}
   write.call(this,k,v);
  };
 });
 await page.locator('#continue').click();
 expect(await saved(page)).toEqual(win);
 expect((await events()).some(e=>e.name==='save_error')).toBe(true);
 expect((await events()).filter(e=>e.name==='level_leave'||e.name==='next_open')).toHaveLength(0);
 await page.locator('#continue').click();
 await expect(page.locator('#level-title')).toHaveText('Уровень 2');
 const transitions=(await events()).filter(e=>e.name==='level_leave'||e.name==='next_open');
 expect(transitions.map(e=>[e.name,e.data.stage])).toEqual([['level_leave',1],['next_open',2]]);
 expect(transitions[0].data.moves).toBe(levels[0].witness.length);
 expect((await saved(page)).wallet).toEqual(win.wallet);
});
