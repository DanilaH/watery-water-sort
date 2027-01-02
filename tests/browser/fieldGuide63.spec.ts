import {test,expect,type Page} from '@playwright/test';
import {stageNumber} from '../../src/core/campaign';
import {guideAttempt} from '../guide-fixtures';
import {startGame} from './navigation';

test.use({viewport:{width:320,height:480},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
async function open(page:Page,stage:number|string){
 const s=guideAttempt(stage);
 s.settings.fast=true;s.settings.sound=false;
 Object.assign(s.wallet!,{coins:0,hints:0,tubes:0,shuffles:0});
 await page.addInitScript(s=>localStorage.setItem('water-sort-v1',JSON.stringify(s)),s);
 await startGame(page);
 await expect(page.locator('#hint')).toBeEnabled();
 await expect(page.locator('#level-title')).toHaveText('Уровень '+stageNumber(s.current));
}
const tube=(page:Page,n:number)=>page.locator('.accessible-field button').nth(n-1);
async function tap(page:Page,...numbers:number[]){
 for(const n of numbers){
  const box=(await tube(page,n).boundingBox())!;
  await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
 }
 await expect(page.locator('#hint')).toBeEnabled();
}
async function visible(page:Page,name:string){
 const notice=page.locator('#notice');
 await expect(notice).toBeVisible();
 const bounds=(await notice.boundingBox())!;
 expect(bounds.x).toBeGreaterThanOrEqual(0);
 expect(bounds.x+bounds.width).toBeLessThanOrEqual(page.viewportSize()!.width+1);
 expect(bounds.y+bounds.height).toBeLessThanOrEqual(page.viewportSize()!.height);
 const hint=(await page.locator('#hint').boundingBox())!;
 // Actions sit under the board in portrait, beside it on a short screen.
 expect(bounds.y+bounds.height<=hint.y||bounds.x+bounds.width<=hint.x).toBe(true);
 if(process.env.QA_SCREENSHOT_DIR)await page.screenshot({path:process.env.QA_SCREENSHOT_DIR+'/'+name+'.png'});
}
const saved=(page:Page)=>page.evaluate(()=>JSON.parse(localStorage.getItem('water-sort-v1')!));

for(const [stage,wrong,source] of [[1,3,2],[4,1,4]])test('a mistaken opening tap keeps the source arrow on stage '+stage,async({page})=>{
 await open(page,stage);
 await page.evaluate(async()=>{
  const path='/src/game/WaterScene.ts',proto=(await import(path)).WaterScene.prototype,reject=proto.reject;
  proto.reject=function(i:number){(window as any).guideScene=this;return reject.call(this,i);};
 });
 await tap(page,wrong);
 await expect(page.locator('#status')).toContainText(stage===1?'Сначала выбери':'В большую колбу можно только наливать');
 expect(await page.evaluate(()=>(window as any).guideScene.coachTube)).toBe(source-1);
 await expect(page.locator('#moves')).toHaveText('Ходов: 0');
});

test('a rotated screen or changed motion preference clears both selection and instruction',async({page})=>{
 await open(page,1);
 for(const change of [()=>page.setViewportSize({width:568,height:320}),()=>page.emulateMedia({reducedMotion:'no-preference'})]){
  await tap(page,2);
  await expect(page.locator('#status')).toHaveText('Теперь нажми на пустую колбу');
  await change();
  await expect(tube(page,2)).toHaveAttribute('aria-pressed','false');
  await expect(page.locator('#status')).toContainText('Нажми на цветную');
 }
});

test('first taps explain the full receiver and guide a real pour to the first seal',async({page})=>{
 await open(page,1);
 const status=page.locator('#status');
 await expect(status).toContainText('Нажми на цветную');
 await visible(page,'first');
 await tap(page,2);await expect(status).toContainText('пустую');
 await tap(page,3);await expect(status).toContainText('Собери жёлтый');
 await visible(page,'first-join');
 await tap(page,2);await expect(status).toContainText('полную колбу');
 await tap(page,1);
 await expect(status).toContainText('Перелей из неё');
 await expect(tube(page,1)).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#moves')).toHaveText('Ходов: 1');
 await visible(page,'first-full');
 await tap(page,2);
 await expect(status).toHaveText('Собери оставшийся цвет');
 await expect(page.locator('#moves')).toHaveText('Ходов: 2');
});

test('a selectable source without any target announces the reason',async({page})=>{
 await open(page,8);
 await tap(page,3);
 await expect(page.locator('#status')).toContainText('некуда перелить');
 await visible(page,'no-target');
 await tap(page,5);await expect(page.locator('#status')).toBeEmpty();
 await tap(page,2);await expect(page.locator('#moves')).toHaveText('Ходов: 1');
});

test('the saved 0.64 fork offers free help and explains the restored position on both branches',async({page})=>{
 await open(page,'water-005@3');
 const help=page.locator('#notice-help'),status=page.locator('#status');
 const recovery=async(reason:string)=>{
  await expect(status).toHaveText('Так цвета не собрать');
  await expect(help).toHaveAccessibleName('Помощь бесплатно');
  await visible(page,'stuck');
  const before=await saved(page);
  await help.tap();
  const confirm=page.getByRole('button',{name:'Вернуться бесплатно'});
  await expect(confirm).toBeVisible();
  expect(await saved(page)).toEqual(before);
  await confirm.tap();
  await expect(status).toContainText(reason);
  await expect(help).toBeHidden();
  expect((await saved(page)).wallet).toMatchObject({coins:0,hints:0,tubes:0,shuffles:0});
 };
 await tap(page,1,5);await recovery('освободить два места');
 await visible(page,'nine-empty');
 await tap(page,5);await tap(page,3,2);
 await recovery('открыть голубой слой');
 await visible(page,'nine-open');
 await expect(tube(page,1)).toHaveAttribute('aria-pressed','true');
 await tap(page,2);await expect(page.locator('#moves')).toHaveText('Ходов: 2');
});

test('invalid worker proof cannot show the automatic return offer',async({page})=>{
 await page.route(url=>url.pathname.endsWith('/recovery.worker.ts')&&url.searchParams.has('worker_file'),route=>
  route.fulfill({contentType:'application/javascript',body:`self.onmessage=({data})=>self.postMessage({
   revision:data.revision,key:'water-003@2',source:JSON.stringify(Object.values(data.attempts)[0]),
   steps:1,path:[{from:2,to:3,amount:1,color:1}]
  });`}));
 await open(page,3);
 await tap(page,2,4);
 const before=await saved(page);
 await page.locator('#notice-help').tap();
 await expect(page.locator('dialog .primary')).toHaveText('Отменить ход');
 await expect(page.locator('dialog')).not.toContainText('Вернуться бесплатно');
 expect(await saved(page)).toEqual(before);
 await page.locator('dialog .primary').tap();
 await expect(page.locator('#moves')).toHaveText('Ходов: 0');
});

test('the first small tube explains capacity and the empty finish on a short screen',async({page})=>{
 await page.setViewportSize({width:568,height:320});
 await open(page,6);
 await expect(page.locator('#status')).toContainText('два слоя');
 await visible(page,'mini-start');
 await tap(page,4,1);
 await expect(page.locator('#status')).toContainText('оставь маленькую колбу пустой');
 await visible(page,'mini-buffer');
});

test('the second board teaches the yellow pair, then leaves the next choice to the player',async({page})=>{
 await open(page,2);
 const status=page.locator('#status');
 await expect(status).toHaveText('Два жёлтых слоя перельются вместе');
 await visible(page,'pair');
 await tap(page,2);
 await expect(status).toHaveText('Нажми на пустую колбу');
 await tap(page,1);
 await expect(status).toHaveText('Колба полна. Перелей из неё один слой');
 await expect(tube(page,1)).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#moves')).toHaveText('Ходов: 0');
 await visible(page,'pair-full');
 await tap(page,3);
 await expect(status).toHaveText('Два жёлтых слоя перельются вместе');
 await expect(tube(page,3)).toHaveAccessibleName(/1 из 4/);
 await tap(page,2);
 await expect(status).toHaveText('Нажми на тот же цвет под стрелкой');
 await tap(page,3);
 await expect(tube(page,3)).toHaveAccessibleName(/3 из 4/);
 await expect(page.locator('#moves')).toHaveText('Ходов: 2');
 await expect(status).toBeEmpty();
 await expect(page.locator('.field-announcement')).toContainText('из колбы 2 в колбу 3');
});

test('the new fork guides a recovery from the actual board and stops at the obvious move',async({page})=>{
 await open(page,11);
 await tap(page,3,5);
 await page.locator('#notice-help').tap();
 await page.getByRole('button',{name:'Вернуться бесплатно'}).tap();
 await expect(page.locator('#status')).toContainText('открыть зелёный слой');
 await expect(page.locator('.field-announcement')).toContainText('из колбы 2 в колбу 5');
 await expect(tube(page,2)).toHaveAttribute('aria-pressed','true');
 await tap(page,5);
 await expect(page.locator('#status')).toBeEmpty();
 await expect(page.locator('#moves')).toHaveText('Ходов: 1');
 await tap(page,1,2);
 await expect(page.locator('#moves')).toHaveText('Ходов: 2');
 expect((await saved(page)).wallet.hints).toBe(0);
});
