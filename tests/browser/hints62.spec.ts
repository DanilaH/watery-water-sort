import {expect, test, type Page} from '@playwright/test';
import {stageNumber} from '../../src/core/campaign';
import {guideAttempt} from '../guide-fixtures';
import {adviceKey, hasHintCredit} from '../../src/core/economy';
import {solveHint} from '../../src/core/hintSolver';
import {moveFor} from '../../src/core/rules';
import {activeKey, attempt, goalFor, moved, undone, type Save} from '../../src/core/session';
import {reloadGame, startGame} from './navigation';

function fixture(stage:number|string){
 const s=guideAttempt(stage);
 s.settings.fast=true;
 s.settings.sound=false;
 Object.assign(s.wallet!,{coins:0,hints:0,tubes:0,shuffles:0});
 return s;
}

const saved=(page:Page):Promise<Save>=>page.evaluate(()=>JSON.parse(localStorage.getItem('water-sort-v1')!));
const tube=(page:Page,n:number)=>page.locator('.accessible-field button').nth(n-1);
const ready=async(page:Page)=>expect(page.locator('#hint')).toBeEnabled();

async function open(page:Page,stage:number,initial:Save){
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.addInitScript(s=>{
  if(!localStorage.getItem('water-sort-v1'))localStorage.setItem('water-sort-v1',JSON.stringify(s));
 },initial);
 await startGame(page);
 await expect(page.locator('#level-title')).toHaveText('Уровень '+stage);
 await ready(page);
}

async function expectAdvice(page:Page,from:number,to:number){
 await expect(page.locator('.field-announcement')).toHaveText(`Перелей из колбы ${from} в колбу ${to}.`);
 await expect(tube(page,from)).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('dialog')).toBeHidden();
 const s=await saved(page);
 expect(s.wallet!.hintAdvice).toEqual({key:adviceKey(s),move:moveFor(attempt(s).board,from-1,to-1,goalFor(s))});
 expect(hasHintCredit(s)).toBe(true);
 return s;
}

async function accept(page:Page,s:Save){
 const move=s.wallet!.hintAdvice!.move;
 await tube(page,move.to+1).press('Enter');
 await ready(page);
 const played=await saved(page);
 expect(attempt(played).board).toEqual(attempt(moved(s,move)).board);
 expect(played.wallet).toEqual(s.wallet);
}

test.use({viewport:{width:390,height:844}});
for(const [stage,source] of [[15,5],[20,4]]){
 test('stage '+stage+' buys hints once and replays for free after a different reveal, Undo and reload',async({page})=>{
  const initial=fixture(stage);
  initial.wallet!.coins=60;
  await open(page,stage,initial);
  await page.locator('#hint').click();
  await page.getByRole('button',{name:'Купить за 60 монет',exact:true}).click();
  await expect(page.locator('dialog')).toBeHidden();
  expect((await saved(page)).wallet).toMatchObject({coins:0,hints:3});
  await page.locator('#hint').click();
  const paid=await expectAdvice(page,source,6);
  expect(paid.wallet).toMatchObject({coins:0,hints:2});

  // Ignore the advice and uncover a layer that stays known after Undo.
  await tube(page,source).press('Enter');
  await tube(page,1).press('Enter');
  await tube(page,6).press('Enter');
  await ready(page);
  expect(attempt(await saved(page)).known).toEqual([1]);
  await page.locator('#undo').click();
  await ready(page);
  await reloadGame(page);
  await expect(page.locator('#hint')).toHaveAccessibleName('Повторить подсказку бесплатно');
  await page.locator('#hint').click();
  const repeat=await expectAdvice(page,source,6);
  expect(attempt(repeat).board).toEqual(attempt(paid).board);
  expect(attempt(repeat).known).toEqual([1]);
  expect(repeat.wallet).toEqual(paid.wallet);
  await accept(page,repeat);
 });

 test('stage '+stage+' replaces unsafe 0.61 advice at zero stock without a paywall',async({page})=>{
  const s=fixture(stage),a=attempt(s);
  const unsafe=moveFor(a.board,0,5,goalFor(s))!;
  s.wallet!.hintAdvice={key:JSON.stringify([activeKey(s),a.board,!!a.thawed,a.known??[]]),move:unsafe};
  s.revision++;
  await open(page,stage,undone(moved(s,unsafe)));
  await expect(page.locator('#hint')).toHaveAccessibleName('Повторить подсказку бесплатно');
  await page.locator('#hint').click();
  const corrected=await expectAdvice(page,source,6);
  expect(corrected.wallet).toMatchObject({coins:0,hints:0});
  expect(attempt(corrected).known).toEqual([1]);
  await reloadGame(page);
  await page.locator('#hint').click();
  const repeat=await expectAdvice(page,source,6);
  expect(repeat.wallet).toEqual(corrected.wallet);
  await accept(page,repeat);
 });
}

// The former stage 9 has moved and gained a new revision. Players can
// still resume its original fork and need the same two-move recovery.
for(const [board,first,to,second,source] of [[3,2,4,3,3],['water-005@3',1,5,2,2]] as const){
 const stage=stageNumber(guideAttempt(board).current);
 test('stage '+stage+' offers a confirmed two-move recovery and playable free hint with all stocks empty',async({page})=>{
  const initial=fixture(board);
  await open(page,stage,initial);
  for(const [from,destination] of [[first,to],[second,first]]){
   await tube(page,from).press('Enter');
   await tube(page,destination).press('Enter');
   await ready(page);
  }
  await expect(page.locator('#moves')).toHaveText('Ходов: 2');
  await expect(page.locator('#notice-help')).toBeVisible();
  const dead=await saved(page);
  await page.locator('#notice-help').click();
  const dialog=page.locator('dialog');
  await expect(dialog).toContainText('Отменим 2 хода');
  expect(await saved(page)).toEqual(dead);
  await dialog.getByRole('button',{name:'Вернуться бесплатно',exact:true}).click();
  await expect(page.locator('#moves')).toHaveText('Ходов: 0');
  await expect(page.locator('#notice-help')).toBeHidden();
  const recovered=await expectAdvice(page,source,to);
  expect(attempt(recovered).board).toEqual(attempt(initial).board);
  expect(attempt(recovered).madeMove).toBe(true);
  expect(recovered.wallet).toMatchObject(dead.wallet!);
  await accept(page,recovered);
 });
}

test('a stale response or a legal but incomplete path cannot spend a hint or select a tube',async({page})=>{
 const s=fixture(15);
 s.wallet!.hints=1;
 const a=attempt(s),result=solveHint(a.board,goalFor(s),activeKey(s));
 expect(result.status).toBe('FOUND');
 const invalid={status:'FOUND',path:[moveFor(a.board,0,5,goalFor(s))!]};
 let replies=0;
 await page.route(url=>url.pathname.endsWith('/solver.worker.ts')&&url.searchParams.has('worker_file'),route=>{
  if(++replies>2)return route.continue();
  return route.fulfill({contentType:'application/javascript',body:`
   self.onmessage=({data})=>self.postMessage({
    requestId:data.requestId,revision:data.revision+${replies===1?1:0},
    result:${JSON.stringify(replies===1?result:invalid)}
   });`});
 });
 await open(page,15,s);
 const before=await saved(page);
 for(let i=1;i<=2;i++){
  await page.locator('#hint').click();
  await ready(page);
  expect(replies).toBe(i);
  expect(await saved(page)).toEqual(before);
  await expect(page.locator('.accessible-field [aria-pressed="true"]')).toHaveCount(0);
  await expect(page.locator('dialog')).toBeHidden();
 }
 await expect(page.locator('#status')).toContainText('Подсказка сохранена');
 await page.locator('#hint').click();
 const confirmed=await expectAdvice(page,5,6);
 expect(confirmed.wallet!.hints).toBe(0);
});
