import {test,expect,type Page} from '@playwright/test';
import {campaign64} from '../../src/core/campaign';
import {fresh,levels,moved,type Save} from '../../src/core/session';

function prior(){
 let s:Save={...fresh(),campaignVersion:2,current:campaign64[16],completed:campaign64.slice(0,16).map(i=>levels[i].id)};
 for(const m of levels[s.current].witness)s=moved(s,m);
 return s;
}
async function load(page:Page,save:Save,blockFlag=false){
 await page.addInitScript(({s,blocked})=>{
  if(!localStorage.getItem('water-sort-v1'))localStorage.setItem('water-sort-v1',JSON.stringify(s));
  if(blocked){
   const set=Storage.prototype.setItem;
   Storage.prototype.setItem=function(key,value){
    if(key==='water-sort-order-notice-65')throw new DOMException('Full','QuotaExceededError');
    set.call(this,key,value);
   };
  }
 },{s:save,blocked:blockFlag});
 await page.goto('/');
 await page.locator('#home-play').waitFor();
}
test('real order change shows once, stays out of saves and does not crowd the controls',async({page})=>{
 const save=prior();
 await page.route('**/src/platform/ads.ts',r=>r.fulfill({contentType:'application/javascript',body:'export class Ads{native=true;prepare(){}banner(){}}'}));
 await load(page,save);
 const note=page.locator('#home-order-note');
 await expect(note).toBeVisible();
 await expect(note).toContainText('Прогресс сохранён');
 await page.evaluate(()=>document.fonts.ready);
 for(const [width,height,banner,inset] of [[320,480,60,24],[360,601,72,0],[390,844,96,24],[568,320,50,16],[480,320,50,16]]){
  await page.setViewportSize({width,height});
  const metrics=await page.evaluate(({banner,inset})=>{
   const style=document.documentElement.style;
   style.setProperty('--banner-height',banner+'px');
   for(const side of ['top','bottom'])style.setProperty('--safe-area-inset-'+side,inset+'px');
   const end=document.querySelector('#banner-slot')!.getBoundingClientRect().top;
   const targets=Array.from(document.querySelectorAll('#home button,#home-order-note,#home-summary'));
   return targets.map(el=>{
    const r=el.getBoundingClientRect();
    return {id:el.id,inside:r.top>=inset-1&&r.bottom<=end&&r.left>=0&&r.right<=innerWidth+1,
     hit:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
   });
  },{banner,inset});
  for(const item of metrics)expect(item,width+'x'+height).toMatchObject({inside:true,hit:true});
 }
 expect(await page.evaluate(()=>localStorage.getItem('water-sort-v1'))).toBe(JSON.stringify(save));
 await page.reload();await page.locator('#home-play').waitFor();await expect(note).toBeHidden();
});
test('a write failure on the optional notice never blocks the home screen',async({page})=>{
 const s=prior();
 s.campaignVersion=3;
 await load(page,s,true);
 await expect(page.locator('#home-order-note')).toBeVisible();
 await expect(page.locator('#home-play')).toBeEnabled();
 await page.locator('#home-play').click();
 await expect(page.locator('#home')).toBeHidden();
 await expect(page.locator('dialog')).toBeHidden();
});
