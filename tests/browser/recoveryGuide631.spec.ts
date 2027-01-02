import {test,expect,type Page} from '@playwright/test';
import {guideAttempt} from '../guide-fixtures';
import {attempt,moved,type Save} from '../../src/core/session';
import {moveFor} from '../../src/core/rules';
import type {GameEvent} from '../../src/platform/analytics';
import {startGame} from './navigation';

test.use({viewport:{width:360,height:640},hasTouch:true,isMobile:true});
const tube=(page:Page,n:number)=>page.locator('.accessible-field button').nth(n-1);
const saved=(page:Page):Promise<Save>=>page.evaluate(()=>JSON.parse(localStorage.getItem('water-sort-v1')!));
const arrow=(page:Page)=>page.evaluate(()=>(window as any).guideScene.coachTube as number|null);
const events=(page:Page)=>page.evaluate(()=>(window as any).guideEvents as GameEvent[]);
async function tap(page:Page,...numbers:number[]){
 for(const n of numbers){
  const box=(await tube(page,n).boundingBox())!;
  await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
 }
}
async function ready(page:Page,n:number){
 await expect(page.locator('#moves')).toHaveText('Ходов: '+n);
 await expect(page.locator('#hint')).toBeEnabled();
}
async function open(page:Page,stock=0){
 let s=guideAttempt('water-005@3');
 s.settings.sound=false;s.wallet!.hints=stock;
 s=moved(s,moveFor(attempt(s).board,0,4)!);
 await page.addInitScript(save=>localStorage.setItem('water-sort-v1',JSON.stringify(save)),s);
 await page.route(url=>url.pathname==='/src/main.ts',async route=>{
  const response=await route.fetch();
  await route.fulfill({response,body:(await response.text())+'\nwindow.guideScene=scene; window.guideEvents=analytics.recent;'});
 });
 await startGame(page);
 await page.locator('#notice-help').tap();
 await page.getByRole('button',{name:'Вернуться бесплатно'}).tap();
 await ready(page,0);
 await expect(tube(page,2)).toHaveAttribute('aria-pressed','true');
}

test('only two risky decisions receive quiet, optional guidance without selecting, playing or billing',async({page})=>{
 await open(page);
 const wallet=(await saved(page)).wallet!;
 await tap(page,5);await ready(page,1);
 await expect(page.locator('#status')).toHaveText('Открой голубой слой');
 await expect(page.locator('.accessible-field [aria-pressed=true]')).toHaveCount(0);
 await expect(page.locator('.field-announcement')).toContainText('из колбы 1 в колбу 2');
 await expect(page.locator('#hint-count')).toBeHidden();
 expect(await arrow(page)).toBe(0);
 if(process.env.QA_SCREENSHOT_DIR)await page.screenshot({path:process.env.QA_SCREENSHOT_DIR+'/recovery-source.png'});
 await tap(page,1);await ready(page,1);
 expect(await arrow(page)).toBe(1);
 await expect(page.locator('#status')).toHaveText('Открой голубой слой');
 await expect(page.locator('.field-announcement')).toContainText('из колбы 1 в колбу 2');
 await expect(tube(page,1)).toHaveAttribute('aria-pressed','true');
 if(process.env.QA_SCREENSHOT_DIR)await page.screenshot({path:process.env.QA_SCREENSHOT_DIR+'/recovery-target.png'});
 await tap(page,2);await ready(page,2);
 expect(await arrow(page)).toBe(0);
 await tap(page,1,5);await ready(page,3);
 expect(await arrow(page)).toBeNull();
 await expect(page.locator('#hint-count')).toBeVisible();
 expect((await saved(page)).wallet).toEqual(wallet);
 expect((await events(page)).filter(e=>e.name==='hint_applied').map(e=>e.data.reason)).toEqual(['recovery','recovery_follow','recovery_follow']);
});

test('requesting the full hint during help never consumes stock and pause releases the next pointer',async({page})=>{
 await open(page,2);
 await tap(page,5);await ready(page,1);
 await page.locator('#hint').tap();
 await expect(tube(page,1)).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#status')).toContainText('открыть голубой слой');
 await tap(page,2);await ready(page,2);
 expect(await arrow(page)).toBe(0);
 await page.locator('#settings').tap();
 await page.getByRole('button',{name:'Продолжить',exact:true}).tap();
 await ready(page,2);
 expect(await arrow(page)).toBeNull();
 await expect(page.locator('.field-announcement')).toBeEmpty();
 await expect(page.locator('#hint-count')).toHaveText('2');
 expect((await events(page)).some(e=>e.name==='hint_spent')).toBe(false);
 expect((await saved(page)).wallet!.hints).toBe(2);
});

test('switching away and back drops guidance without blocking either move',async({page})=>{
 await open(page);
 await tap(page,5);await ready(page,1);
 await tap(page,3);
 expect(await arrow(page)).toBeNull();
 await expect(page.locator('.field-announcement')).toBeEmpty();
 await expect(tube(page,3)).toHaveAttribute('aria-pressed','true');
 await tap(page,1,2);await ready(page,2);
 expect(await arrow(page)).toBeNull();
 expect((await events(page)).filter(e=>e.name==='hint_applied').map(e=>e.data.reason)).toEqual(['recovery']);
});

test('a pair queued during the recovery pour takes priority and receives no hint attribution',async({page})=>{
 await page.clock.install();
 await open(page);
 await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
 await tap(page,5,1,2);
 await expect(page.locator('#status')).toContainText('Следующий ход выбран');
 await page.clock.resume();
 await ready(page,2);
 expect(await arrow(page)).toBeNull();
 expect((await events(page)).filter(e=>e.name==='hint_applied').map(e=>e.data.reason)).toEqual(['recovery']);
});
