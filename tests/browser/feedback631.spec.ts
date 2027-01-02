import {test, expect, type Page} from '@playwright/test';
import {attempt, fresh, moved, type Save} from '../../src/core/session';
import {guideAttempt} from '../guide-fixtures';
import {moveFor} from '../../src/core/rules';
import {startGame} from './navigation';

test.use({hasTouch:true,isMobile:true});
async function open(page:Page,s:Save,width:number,height:number,light:boolean){
 await page.setViewportSize({width,height});
 s.settings={...s.settings,sound:false,theme:light?'ice':'blue',light};
 await page.addInitScript(s=>localStorage.setItem('water-sort-v1',JSON.stringify(s)),s);
 await page.route('**/src/platform/ads.ts',r=>r.fulfill({contentType:'application/javascript',body:'export class Ads{native=true;prepare(){}banner(){}}'}));
 await startGame(page);
 await expect(page.locator('#hint')).toBeEnabled();
}

for(const [width,height] of [[360,720],[320,480],[568,320]]){
 test(`earned amount stays beside stars and Next remains stationary at ${width}x${height}`,async({page})=>{
  let s=fresh();
  const extra=width!==360;
  if(extra)await page.emulateMedia({reducedMotion:'reduce'});
  // A detour costs one star, so the longer title and improvement tip must fit too.
  const opening=extra?[[0,2],[2,3],[3,2],[1,0]]:[[0,2],[1,0]];
  for(const [a,b] of opening)s=moved(s,moveFor(attempt(s).board,a,b)!);
  await open(page,s,width,height,width===320);
  await page.evaluate(()=>{
   const receipt=document.querySelector('#earned-coins')!;
   const measure=()=>['finish-title','earned-stars','earned-coins','continue'].map(id=>{
    const r=document.getElementById(id)!.getBoundingClientRect();
    return [r.x,r.y,r.width,r.height];
   });
   const w=window as any;
   w.resultBounds=measure;
   new MutationObserver(()=>{if(!receipt.hasAttribute('hidden'))w.firstResult=measure()}).observe(receipt,{attributes:true,attributeFilter:['hidden']});
  });
  for(const n of [1,2])await page.locator('.accessible-field button').nth(n).press('Enter');
  await expect(page.locator('#earned-coins')).toHaveText(extra?'+20':'+30');
  await expect(page.locator('#next-star-goal')).toBeVisible({visible:extra});
  if(extra)await expect(page.locator('#next-star-goal')).toHaveText('5 ходов · 3 ★ за 3 хода');
  if(!extra)await page.waitForTimeout(1900);
  await expect(page.locator('#earned-coins')).toBeVisible();
  const bounds=await page.evaluate(()=>{
   const w=window as any;
   const box=(id:string)=>document.getElementById(id)!.getBoundingClientRect();
   const row=box('feedback'),next=box('continue');
   const inside=['finish-title','earned-stars','earned-coins','next-star-goal'].every(id=>{
    const r=box(id);
    return !r.width || r.left>=row.left&&r.right<=next.left&&r.top>=row.top&&r.bottom<=row.bottom;
   });
   return {first:w.firstResult,current:w.resultBounds(),inside,height:next.height,
    gap:box('earned-coins').left-box('earned-stars').right};
  });
  expect(bounds.current).toEqual(bounds.first);expect(bounds.inside).toBe(true);
  expect(bounds.gap).toBeGreaterThan(0);expect(bounds.height).toBeGreaterThanOrEqual(48);
  await page.locator('#continue').tap();
  await expect(page.locator('#earned-coins')).toBeHidden();
 });
}

test('short portrait shows usable secondary recovery actions without competing with free return',async({page})=>{
 const s=guideAttempt('water-005@3');
 await open(page,s,320,480,true);
 const actions=page.locator('.boosters button:visible');
 await expect(actions).toHaveCount(4);
 for(const item of await actions.all()){
  const b=(await item.boundingBox())!;
  expect(Math.min(b.width,b.height)).toBeGreaterThanOrEqual(48);
 }
 await expect(page.locator('.boost-count:visible')).toHaveCount(3);
 for(const i of [0,4])await page.locator('.accessible-field button').nth(i).press('Enter');
 await page.locator('#notice-help').tap();
 const primary=page.locator('.rescue-dialog .dialog-actions .primary');
 await expect(primary).toHaveText('Вернуться бесплатно');
 const buttons=page.locator('.rescue-dialog .dialog-actions button');
 await expect(buttons).toHaveCount(4);
 const edge=(await page.locator('#banner-slot').boundingBox())!.y;
 for(const button of await buttons.all()){
  const box=(await button.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(48);expect(box.y+box.height).toBeLessThanOrEqual(edge);
  const skin=await button.evaluate(el=>({primary:el.classList.contains('primary'),display:getComputedStyle(el,'::before').display}));
  expect(skin.display==='none').toBe(!skin.primary);
 }
 await primary.tap();await expect(page.locator('dialog')).toBeHidden();
 await expect(page.locator('#moves')).toHaveText('Ходов: 0');
});
