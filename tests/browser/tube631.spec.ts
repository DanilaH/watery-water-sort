import {expect,test,type Page} from '@playwright/test';
import {fresh} from '../../src/core/session';
import {advanceFrames} from './controlled-frames';

async function open(page:Page,index=0,reduced=false){
 const save={...fresh(),current:index};
 save.settings.sound=false;
 await page.clock.install();
 await page.setViewportSize({width:320,height:560});
 await page.emulateMedia({reducedMotion:reduced?'reduce':'no-preference'});
 await page.addInitScript(s=>localStorage.setItem('water-sort-v1',JSON.stringify(s)),save);
 await page.goto('/');
 await page.evaluate(async()=>{
  const path='/src/game/WaterScene.ts',m=await import(path);
  const draw=m.WaterScene.prototype.renderAt,land=m.WaterScene.prototype.land,w=window as any;
  w.returns=[];
  m.WaterScene.prototype.renderAt=function(...args:any[]){
   w.tubeScene=this;
   return draw.apply(this,args);
  };
  m.WaterScene.prototype.land=function(i:number,...args:any[]){
   const x=this.liquid.get(i)?.x??0;
   land.call(this,i,...args);
   if(args[1])w.returns.push([i,x,this.liquid.get(i)?.x??0,this.liquid.get(i)?.v??0]);
  };
 });
 await page.locator('#home-play').click();
 await page.waitForFunction(()=>!!(window as any).tubeScene?.ready);
 await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+950));
 const canvas=(await page.locator('#board canvas').boundingBox())!;
 const poses=await page.evaluate(()=>(window as any).tubeScene.positions() as {x:number;y:number;h:number}[]);
 return {canvas,poses,tap:(i:number)=>page.mouse.click(canvas.x+poses[i].x,canvas.y+poses[i].y+poses[i].h/2)};
}

test('opposite returns preserve the water position and send the remaining liquid towards the leading wall',async({page})=>{
 const {tap}=await open(page);
 await tap(0);await tap(2);await advanceFrames(page,'tubeScene',660);
 await tap(1);await tap(0);await advanceFrames(page,'tubeScene',660);
 const impacts=await page.evaluate(()=>(window as any).returns as number[][]);
 expect(impacts.map(a=>a[0])).toEqual([0,1]);
 for(const [,before,after]of impacts)expect(before).toBe(after);
 expect(impacts[0][3]).toBeGreaterThan(0);
 expect(impacts[1][3]).toBeLessThan(0);
 await expect(page.locator('#moves')).toHaveText('Ходов: 2');
 await page.clock.resume();
});

test('a raised lower rim still deselects its own tube on a short two-row board',async({page})=>{
 const {canvas,poses,tap}=await open(page,6);
 const lower=5;
 expect(poses[lower].y).toBeGreaterThan(poses[0].y);
 await tap(lower);await advanceFrames(page,'tubeScene',160);
 const rim=await page.evaluate(i=>(window as any).tubeScene.hitPolygons.get(i)[0].y,lower);
 expect(rim).toBeLessThan(poses[lower].y-14);
 await expect(page.locator('[data-tube="5"]')).toHaveAttribute('aria-pressed','true');
 await page.mouse.click(canvas.x+poses[lower].x,canvas.y+rim+1);
 await expect(page.locator('[data-tube][aria-pressed="true"]')).toHaveCount(0);
 await expect(page.locator('#moves')).toHaveText('Ходов: 0');
 await page.clock.resume();
});

for(const reduced of [false,true])test('an empty first tap gives short feedback without persisting lateral motion, reduced='+reduced,async({page})=>{
 const {tap,poses}=await open(page,0,reduced);
 const center=()=>page.evaluate(()=>{
  const scene=(window as any).tubeScene,p=scene.hitPolygons.get(2);
  return {x:(p[0].x+p[1].x)/2,active:scene.pulses.has(2)};
 });
 await tap(2);await advanceFrames(page,'tubeScene',40);
 const first=await center();
 expect(first.active).toBe(true);
 if(reduced)expect(first.x).toBeCloseTo(poses[2].x);
 else expect(first.x).toBeGreaterThan(poses[2].x+1);
 await advanceFrames(page,'tubeScene',240);
 const end=await center();
 expect(end.active).toBe(false);expect(end.x).toBeCloseTo(poses[2].x);
 await expect(page.locator('#moves')).toHaveText('Ходов: 0');
 await page.clock.resume();
});
