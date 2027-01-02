import {test,expect,type Page} from '@playwright/test';
import {fresh,levels,moved,levelKey,type Save} from '../../src/core/session';
import {campaign} from '../../src/core/campaign';
const eligible=campaign[4];
const saved=(p:Page):Promise<Save>=>p.evaluate(()=>JSON.parse(localStorage.getItem('water-sort-v1')!));
async function open(p:Page,last=false){
 let s=fresh();s.settings.sound=false;s.current=last?campaign.at(-1)!:eligible;s.completed=campaign.slice(0,last?-1:4).map(i=>levels[i].id);
 // A fully cleared save opens the map directly. Win the last board on screen.
 const path=levels[s.current].witness;
 for(const m of last?path.slice(0,-1):path)s=moved(s,m);
 await p.route(url=>url.pathname==='/src/platform/ads.ts',r=>r.fulfill({contentType:'application/javascript',body:`export class Ads{native=true;prepare(){}banner(){}returnFromInterstitial(){if(window.lost43){window.retry43=(window.retry43||0)+1;window.dismiss43('returned')}}show(){window.adCalls43=(window.adCalls43||0)+1;return new Promise((resolve,reject)=>{window.dismiss43=(status='shown')=>resolve({status});window.fail43=()=>reject(Error('Bridge failure'))})}}`}));
 await p.route(url=>url.pathname==='/src/main.ts',async route=>{const response=await route.fetch();await route.fulfill({response,body:(await response.text())+`\nwindow.events43=analytics.recent;window.activity43=typeof onNativeActivity==='function'?onNativeActivity:undefined;`});});
 await p.addInitScript(s=>{localStorage.setItem('water-sort-v1',JSON.stringify(s));(window as any).hidden43=false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>(window as any).hidden43});},s);
 await p.goto('/');await p.locator('#home-play').click();
 if(last){
  const move=path.at(-1)!;
  await expect(p.locator('#hint')).toBeEnabled();
  for(const i of [move.from,move.to])await p.locator('.accessible-field button').nth(i).press('Enter');
 }
 await expect(p.locator('#continue')).toBeVisible();
}
type Reason='hidden'|'page'|'native';
async function lifecycle(p:Page,reason:Reason,on:boolean){await p.evaluate(({reason,on})=>{
 if(reason==='hidden'){(window as any).hidden43=on;document.dispatchEvent(new Event('visibilitychange'));}
 if(reason==='page')window.dispatchEvent(new Event(on?'pagehide':'pageshow'));
 if(reason==='native')(window as any).activity43(!on);
 },{reason,on});}
for(const reason of ['hidden','page','native'] as const)test(`dismiss before delayed ${reason} resume retains Next and advances automatically once`,async({page})=>{
 await open(page);await page.locator('#continue').click();await lifecycle(page,reason,true);await page.evaluate(()=>(window as any).dismiss43());await expect(page.locator('body')).toHaveAttribute('data-game-paused','true');expect((await saved(page)).current).toBe(eligible);
 // Repeated clicks during return cannot request another ad or discard the pending transition.
 await page.locator('#continue').evaluate((b:HTMLButtonElement)=>{b.click();b.click();});await lifecycle(page,reason,false);await expect(page.locator('#level-title')).toHaveText('Уровень 6');expect(await page.evaluate(()=>(window as any).adCalls43)).toBe(1);await lifecycle(page,reason,false);await expect(page.locator('#level-title')).toHaveText('Уровень 6');
});
for(const order of [['hidden','native','page'],['native','page','hidden'],['page','hidden','native']] as Reason[][])test(`all lifecycle blockers must clear after dismiss: ${order.join('/')}`,async({page})=>{
 await open(page);await page.locator('#continue').click();for(const r of order)await lifecycle(page,r,true);await page.evaluate(()=>(window as any).dismiss43());
 for(const r of order.slice(0,-1)){await lifecycle(page,r,false);expect((await saved(page)).current).toBe(eligible);}await lifecycle(page,order.at(-1)!,false);await expect(page.locator('#level-title')).toHaveText('Уровень 6');expect(await page.evaluate(()=>(window as any).adCalls43)).toBe(1);
});
test('foreground before dismiss never advances behind a still-open fullscreen ad',async({page})=>{
 await open(page);await page.locator('#continue').click();await lifecycle(page,'native',true);await lifecycle(page,'hidden',true);await lifecycle(page,'native',false);await lifecycle(page,'hidden',false);expect((await saved(page)).current).toBe(eligible);await expect(page.locator('body')).toHaveAttribute('data-game-paused','true');await page.evaluate(()=>(window as any).dismiss43());await expect(page.locator('#level-title')).toHaveText('Уровень 6');
});
test('explicit navigation home cancels a delayed transition instead of overriding the player',async({page})=>{
 await open(page);await page.locator('#continue').click();await lifecycle(page,'page',true);await page.locator('#menu').evaluate((b:HTMLButtonElement)=>b.click());await page.evaluate(()=>(window as any).dismiss43());await lifecycle(page,'page',false);await expect(page.locator('#home')).toBeVisible();expect((await saved(page)).current).toBe(eligible);await page.locator('#home-play').click();await page.locator('#continue').click();await expect(page.locator('#level-title')).toHaveText('Уровень 6');expect(await page.evaluate(()=>(window as any).adCalls43)).toBe(1);
});
test('bridge rejection still completes the requested transition after foreground returns',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await open(page);await page.locator('#continue').click();await lifecycle(page,'hidden',true);await page.evaluate(()=>(window as any).fail43());await lifecycle(page,'hidden',false);await expect(page.locator('#level-title')).toHaveText('Уровень 6');expect(errors).toEqual([]);
});
test('the last level opens level selection automatically after delayed resume',async({page})=>{
 await open(page,true);await page.locator('#continue').click();await lifecycle(page,'hidden',true);await page.evaluate(()=>(window as any).dismiss43());await lifecycle(page,'hidden',false);await expect(page.getByRole('heading',{name:'Уровни',exact:true})).toBeVisible();expect(await page.evaluate(()=>(window as any).adCalls43)).toBe(1);
});

test('explicit Undo cancels delayed Next and preserves the requested earlier board',async({page})=>{
 await open(page);const before=await saved(page);await page.locator('#continue').click();await lifecycle(page,'page',true);await page.locator('#undo').evaluate((b:HTMLButtonElement)=>b.click());await page.evaluate(()=>(window as any).dismiss43());await lifecycle(page,'page',false);const after=await saved(page);expect(after.current).toBe(eligible);expect(after.attempts[levelKey(eligible)].history).toHaveLength(before.attempts[levelKey(eligible)].history.length-1);await expect(page.locator('#continue')).toBeHidden();expect(await page.evaluate(()=>(window as any).adCalls43)).toBe(1);
});

test('settings opened while dismissal is pending closes again after native return and Next remains usable',async({page})=>{
 await open(page);await page.locator('#continue').click();await lifecycle(page,'native',true);await lifecycle(page,'native',false);
 await page.locator('#settings').evaluate((b:HTMLButtonElement)=>b.click());await expect(page.locator('dialog')).toBeVisible();
 await page.getByRole('button',{name:'Закрыть',exact:true}).click();await expect(page.locator('dialog')).toBeVisible();
 await page.evaluate(()=>(window as any).dismiss43());await page.getByRole('button',{name:'Закрыть',exact:true}).click();await expect(page.locator('dialog')).toBeHidden();await expect(page.locator('body')).toHaveAttribute('data-game-paused','false');
 await page.locator('#continue').click();await expect(page.locator('#level-title')).toHaveText('Уровень 6');expect(await page.evaluate(()=>(window as any).adCalls43)).toBe(1);
});

for(const control of ['continue','settings'])test(`real tap on ${control} reconciles a missing dismissal without replaying input`,async({page})=>{
 await open(page);await page.locator('#continue').click();await lifecycle(page,'native',true);await lifecycle(page,'native',false);
 await page.locator('#continue').evaluate((b:HTMLButtonElement)=>b.click());
 expect((await saved(page)).current).toBe(eligible);
 await page.evaluate(()=>(window as any).lost43=true);await page.locator('#'+control).click();await expect(page.locator('#level-title')).toHaveText('Уровень 6');
 await expect(page.locator('dialog')).toBeHidden();expect(await page.evaluate(()=>[(window as any).adCalls43,(window as any).retry43])).toEqual([1,1]);
 expect(await page.evaluate(()=>(window as any).events43.filter((e:any)=>['next_tap','next_foreground','interstitial_result'].includes(e.name)||e.name==='level_start'&&e.data.reason==='next').map((e:any)=>[e.name,e.data.stage,e.data.status??'']))).toEqual([['next_tap',5,''],['next_foreground',5,''],['interstitial_result',5,'returned'],['level_start',6,'']]);
 await page.locator('#settings').click();await expect(page.locator('dialog')).toBeVisible();
});

test('Next input, decision and committed destination share one transition ID',async({page})=>{
 await open(page);await page.locator('#continue').click();await page.evaluate(()=>(window as any).dismiss43());await expect(page.locator('#level-title')).toHaveText('Уровень 6');
 const records=await page.evaluate(()=>(window as any).events43.filter((e:any)=>['next_input','next_decision','next_open'].includes(e.name)));
 expect(records.map((e:any)=>e.name)).toEqual(['next_input','next_decision','next_open']);expect(new Set(records.map((e:any)=>e.data.transition_id)).size).toBe(1);expect(records[2].data).toMatchObject({source_stage:5,destination:'6',stage:6});
});
