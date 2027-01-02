import {test,expect,type Page} from '@playwright/test';
import {startGame} from './navigation';
import {campaign} from '../../src/core/campaign';
import {enterLevel,fresh} from '../../src/core/session';

test.use({hasTouch:true,isMobile:true,viewport:{width:360,height:720}});

async function noticeMetrics(page:Page){
 return page.evaluate(async()=>{
  await document.fonts.ready;
  await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
  const rect=(selector:string)=>document.querySelector(selector)!.getBoundingClientRect();
  const notice=rect('#notice'),controls=rect('nav.boosters');
  const tubes=Array.from(document.querySelectorAll('.accessible-field button'),node=>node.getBoundingClientRect());
  return {
   fromField:notice.top-Math.max(...tubes.map(t=>t.bottom)),
   clipped:notice.left<0||notice.right>innerWidth||notice.bottom>innerHeight,
   fromControls:Math.max(controls.left-notice.right,controls.top-notice.bottom),
   font:parseFloat(getComputedStyle(document.querySelector('#status')!).fontSize),
   minTap:Math.min(...tubes.map(t=>Math.min(t.width,t.height)))
  };
 });
}

for(const stage of [1,9])test('the guide fits below the touch targets as space changes, stage '+stage,async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 const save=enterLevel(fresh(),campaign[stage-1]);
 await page.addInitScript(s=>localStorage.setItem('water-sort-v1',JSON.stringify(s)),save);
 await startGame(page);
 if(stage===9){
  for(const i of [0,4]){
   const box=(await page.locator('.accessible-field button').nth(i).boundingBox())!;
   await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
  }
  await expect(page.locator('#notice-help')).toBeVisible();
 }
 for(const [width,height,banner] of [[360,720,0],[320,480,60],[360,640,80],[390,844,0],[568,320,50]]){
  await page.setViewportSize({width,height});
  await page.evaluate(b=>{
   document.body.classList.toggle('with-banner',b>0);
   document.documentElement.style.setProperty('--banner-height',b+'px');
  },banner);
  const m=await noticeMetrics(page),label=JSON.stringify({width,height,banner,m});
  expect(m.clipped,label).toBe(false);
  expect(m.minTap,label).toBeGreaterThanOrEqual(48);
  expect(m.fromControls,label).toBeGreaterThanOrEqual(0);
  expect(m.fromField,label).toBeGreaterThanOrEqual(4);
  expect(m.fromField,label).toBeLessThan(100);
  expect(m.font,label).toBeGreaterThanOrEqual(height<430?13:width<=350?14:15);
  if(stage===9)expect((await page.locator('#notice-help').boundingBox())!.height).toBeGreaterThanOrEqual(48);
 }
});

test('changing guide copy keeps the touch targets still and respects reduced motion',async({page})=>{
 await page.addInitScript(()=>{
  const play=Element.prototype.animate;
  (window as any).guideShows=0;
  Element.prototype.animate=function(...args){
   if(this.id==='status')(window as any).guideShows++;
   return play.apply(this,args);
  };
 });
 await startGame(page);
 const status=page.locator('#status'),source=page.locator('.accessible-field button').first();
 const initial=(await source.boundingBox())!;
 const tap=()=>page.touchscreen.tap(initial.x+initial.width/2,initial.y+initial.height/2);
 const count=()=>page.evaluate(()=>(window as any).guideShows);
 const before=await count();await tap();
 await expect(status).toHaveText('Теперь нажми на пустую колбу');
 expect(await count()).toBeGreaterThan(before);
 expect(await source.boundingBox()).toEqual(initial);
 await page.emulateMedia({reducedMotion:'reduce'});
 await expect(source).toHaveAttribute('aria-pressed','false');
 const reduced=await count();await tap();
 await expect(status).toHaveText('Теперь нажми на пустую колбу');
 expect(await count()).toBe(reduced);
 expect(await source.boundingBox()).toEqual(initial);
});
