import {test,expect} from '@playwright/test';
import {fresh,levels,moved,seededRestart,attempt,activeKey} from '../../src/core/session';
import {campaign} from '../../src/core/campaign';
import {targets} from '../../src/core/ratings';

for(const hard of [false,true])test(`home controls fit before any scroll with a changing banner, hard=${hard}`,async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 if(hard){
  const state=seededRestart({...fresh(),current:campaign[14]});
  await page.addInitScript(s=>localStorage.setItem('water-sort-v1',JSON.stringify(s)),state);
 }
 await page.route('**/src/platform/ads.ts',r=>r.fulfill({contentType:'application/javascript',body:'export class Ads{native=true;prepare(){}banner(){}}'}));
 await page.goto('/');await page.locator('#home-play').waitFor();await page.evaluate(()=>document.fonts.ready);
 await expect(page.locator('#home-challenge')).toBeVisible({visible:hard});
 for(const [width,height,banner,inset] of [[360,600,72,0],[360,601,72,0],[360,604,72,0],[360,640,80,24],[320,480,60,24],[393,780,96,24]]){
  await page.setViewportSize({width,height});
  const result=await page.evaluate(({banner,inset})=>{
   const style=document.documentElement.style;
   style.setProperty('--banner-height',banner+'px');
   for(const side of ['top','bottom'])style.setProperty('--safe-area-inset-'+side,inset+'px');
   const home=document.querySelector('#home')!,edge=document.querySelector('#banner-slot')!.getBoundingClientRect().top;
   const buttons=Array.from(home.querySelectorAll('button')).map(el=>{
    const r=el.getBoundingClientRect();
    return {id:el.id,size:r.height,top:r.top,bottom:r.bottom,hit:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
   });
   return {edge,buttons,scroll:home.scrollTop};
  },{banner,inset});
  expect(result.edge).toBe(height-banner-inset);expect(result.scroll).toBe(0);
  expect(result.buttons).toHaveLength(4);
  for(const control of result.buttons){
   const label=control.id+' at '+width+'x'+height;
   expect(control.size,label).toBeGreaterThanOrEqual(44);
   expect(control.top,label).toBeGreaterThanOrEqual(inset);
   expect(control.bottom,label).toBeLessThanOrEqual(result.edge-4);
   expect(control.hit,label).toBe(true);
  }
 }
});

test('map emphasizes only the current level and pause shows the score before and after undo',async({page})=>{
 const s=moved(fresh(),levels[0].witness[0]);
 await page.addInitScript(s=>localStorage.setItem('water-sort-v1',JSON.stringify(s)),s);
 await page.goto('/');await page.locator('#home-levels').click();
 const primary=page.locator('dialog .gel-primary');await expect(primary).toHaveCount(1);
 await expect(primary).toHaveAttribute('aria-current','step');
 await page.getByRole('button',{name:'В главное меню',exact:true}).click();await page.locator('#home-play').click();
 const pause=page.getByRole('button',{name:'Пауза',exact:true});
 await pause.click();
 await expect(page.locator('#star-target')).toHaveAccessibleName(/3 из 3 · До 3 ходов · сделано 1/);
 await expect(page.locator('#pause-progress')).toHaveText('До 3 ходов · сделано 1');
 await page.locator('.pause-resume').click();await page.locator('#undo').click();await pause.click();
 await expect(page.locator('#pause-progress')).toHaveText('До 3 ходов · сделано 0');
});

test('pause excludes prepared receiver pours from the goal and move counter',async({page})=>{
 const s=seededRestart({...fresh(),current:campaign[3]});
 const offset=attempt(s).setup??0;expect(offset).toBeGreaterThan(0);
 await page.addInitScript(s=>localStorage.setItem('water-sort-v1',JSON.stringify(s)),s);
 await page.goto('/');await page.locator('#home-play').click();await page.locator('#settings').click();
 await expect(page.locator('#pause-progress')).toHaveText(`До ${targets(activeKey(s)).three-offset} ходов · сделано 0`);
});
