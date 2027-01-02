import {finishSeeded} from './navigation';
import {hint48} from './navigation';
import {test,expect,type Page} from '@playwright/test';
import {fresh,levels,moved,attempt,restarted,levelKey,type Save} from '../../src/core/session';
import {campaign} from '../../src/core/campaign';
import {settleEconomy} from '../../src/core/economy';
async function saved(p:Page):Promise<Save>{return p.evaluate(()=>JSON.parse(localStorage.getItem('water-sort-v1')!));}
async function open(p:Page,s:Save){s.settings.sound=false;await p.addInitScript(s=>{if(sessionStorage.e42)return;sessionStorage.e42='1';localStorage.setItem('water-sort-v1',JSON.stringify(s));},s);await p.goto('/');await p.locator('#home-play').click();await p.waitForTimeout(250);}
const coinButton=(p:Page)=>p.getByRole('button',{name:'Получить 80 монет · реклама',exact:true});
test('one paid hint is restored on repeated click and reload, and does not promise perfect stars',async({page})=>{
 await open(page,{...fresh(),current:2});await hint48(page);await expect(page.locator('#status')).toContainText('Перелей');expect((await saved(page)).wallet!.hints).toBe(2);expect((await saved(page)).wallet!.shuffles).toBe(3);await hint48(page);expect((await saved(page)).wallet!.hints).toBe(2);await page.reload();await page.locator('#home-play').click();await hint48(page);await expect(page.locator('#status')).toContainText('Перелей');expect((await saved(page)).wallet!.hints).toBe(2);
});
test('empty inventory offers an explicit purchase and a rewarded grant does not automatically spend coins',async({page})=>{
 await page.route('**/src/main.ts',async route=>{const response=await route.fetch();await route.fulfill({response,body:(await response.text())+'\nwindow.offerEvents=analytics.recent;'});});
 const s={...fresh(),current:2};s.wallet!.hints=0;await page.route('**/src/platform/rewarded.ts',r=>r.fulfill({contentType:'application/javascript',body:`export class Rewarded{async pending(){return []}async ack(){}async cancel(){}async request(level){return {status:'rewarded',receipt:{token:'coin-proof',level}}}}`}));await open(page,s);await hint48(page);await expect(page.getByRole('heading',{name:'Монеты',exact:true})).toBeVisible();await coinButton(page).click();await expect(page.getByRole('heading',{name:'3 подсказки хода',exact:true})).toBeVisible();let n=await saved(page);expect(n.wallet!.coins).toBe(80);expect(n.wallet!.hints).toBe(0);expect(n.wallet!.shuffles).toBe(3);expect((await saved(page)).wallet!.coins).toBe(80);await page.locator('dialog').getByRole('button',{name:'Отмена',exact:true}).click();expect((await saved(page)).wallet!.coins).toBe(80);await hint48(page);await page.getByRole('button',{name:'Купить за 60 монет',exact:true}).click();await expect(page.locator('dialog')).toBeHidden();n=await saved(page);expect(n.wallet).toMatchObject({coins:20,hints:3});expect(await page.evaluate(()=>(window as any).offerEvents.filter((e:any)=>['coins_offer','boost_offer'].includes(e.name)).map((e:any)=>[e.name,e.data.reason,e.data.balance,e.data.amount]))).toEqual([['coins_offer','hint',0,80],['boost_offer','hint',80,60],['boost_offer','hint',80,60]]);await hint48(page);await expect(page.locator('#status')).toContainText('Перелей');expect((await saved(page)).wallet!.hints).toBe(2);
});
test('a failed hint save neither consumes inventory nor displays unsaved advice',async({page})=>{
 await open(page,{...fresh(),current:2});const before=await saved(page);await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw Error('Quota')};});await hint48(page);await expect(page.locator('#status')).toContainText('не принято');expect(await saved(page)).toEqual(before);
});
test('coin receipt recovered after restart is credited once and may be acknowledged repeatedly',async({page})=>{
 const s={...fresh(),current:2};s.wallet!.adOrder='coins:pending';await page.route('**/src/platform/rewarded.ts',r=>r.fulfill({contentType:'application/javascript',body:`export class Rewarded{async pending(){return [{token:'recovered-coin',level:'coins:pending'}]}async ack(){window.ack42=(window.ack42||0)+1}async cancel(){}async request(){throw Error('No second ad')}}`}));await open(page,s);await expect(page.locator('#coins')).toHaveText('80');await page.reload();await page.locator('#home-play').click();await expect(page.locator('#coins')).toHaveText('80');expect((await saved(page)).wallet!.receipts).toEqual(['recovered-coin']);
});
test('coin purchase failure leaves both coins and inventory untouched',async({page})=>{
 const s={...fresh(),current:2};s.wallet!.coins=80;s.wallet!.hints=0;await open(page,s);await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw Error('Quota')};});await hint48(page);await page.getByRole('button',{name:'Купить за 60 монет',exact:true}).click();expect((await saved(page)).wallet).toMatchObject({coins:80,hints:0});await expect(page.locator('.dialog-body')).toContainText('не принято');
});
test('rewarded no-fill and early closure do not create coins or hide the shop',async({page})=>{
 const s={...fresh(),current:2};s.wallet!.hints=0;await page.route('**/src/platform/rewarded.ts',r=>r.fulfill({contentType:'application/javascript',body:`export class Rewarded{async pending(){return []}async ack(){}async cancel(){}async request(){return {status:'closed'}}}`}));await open(page,s);await hint48(page);await coinButton(page).click();await expect(page.locator('.dialog-body')).toContainText('не завершён');expect((await saved(page)).wallet).toMatchObject({coins:0,hints:0});
});
for(const size of [{width:320,height:480},{width:568,height:320},{width:390,height:844}])test(`reserved native banner remains below controls ${size.width}x${size.height}`,async({page})=>{
 await page.setViewportSize(size);await page.route('**/src/platform/ads.ts',r=>r.fulfill({contentType:'application/javascript',body:`export class Ads{native=true;constructor(slot){this.slot=slot}prepare(){}async show(){return {status:'unavailable'}}banner(v){if(v){this.slot.style.setProperty('--banner-height','60px');document.getElementById('app').style.setProperty('--banner-height','60px')}}}`}));await open(page,{...fresh(),current:11});
 const slot=(await page.locator('#banner-slot').boundingBox())!,board=(await page.locator('#board canvas').boundingBox())!;expect(board.height).toBeGreaterThan(90);expect(slot.y+slot.height).toBeLessThanOrEqual(size.height+1);for(const id of ['undo','hint','shuffle','extra-tube','wallet']){const box=(await page.locator('#'+id).boundingBox())!;expect(box.y+box.height).toBeLessThanOrEqual(slot.y+.1);expect(box.height).toBeGreaterThanOrEqual(id==='wallet'?28:48);}await hint48(page);await expect(page.locator('#status')).toContainText('Перелей');
});
test('short portrait banner fits before the native SDK can report a height',async({page})=>{
 await page.setViewportSize({width:390,height:420});
 await page.route('**/src/platform/ads.ts',r=>r.fulfill({contentType:'application/javascript',body:'export class Ads{native=true;prepare(){}banner(){}}'}));
 await open(page,{...fresh(),current:2});
 const slot=(await page.locator('#banner-slot').boundingBox())!;
 expect(slot.height).toBe(50);expect(slot.y+slot.height).toBeLessThanOrEqual(420);
});
for(const stage of [3,4,5])test(`interstitial eligibility after winning stage ${stage}`,async({page})=>{
 let s=fresh();s.current=campaign[stage-1];s.completed=campaign.slice(0,stage-1).map(i=>levels[i].id);for(const m of levels[s.current].witness.slice(0,-1))s=moved(s,m);s=settleEconomy(s);
 await page.route('**/src/platform/ads.ts',r=>r.fulfill({contentType:'application/javascript',body:`export class Ads{native=true;prepare(){}banner(){}async show(){sessionStorage.ads42='1';return {status:'unavailable'}}}`}));
 await open(page,s);await finishSeeded(page,levels[s.current].witness.at(-1)!);expect(await page.evaluate(()=>sessionStorage.ads42)).toBeUndefined();
 await page.locator('#continue').click();await expect(page.locator('#level-title')).toHaveText('Уровень '+(stage+1));
 expect(await page.evaluate(()=>sessionStorage.ads42)).toBe(stage===5?'1':undefined);
 if(stage===5)expect((await saved(page)).wallet!.adAttemptAfter).toBeGreaterThan(Date.now());
});

test('earned native coins recover even when the game backup predates its offer',async({page})=>{
 await page.route('**/src/platform/rewarded.ts',r=>r.fulfill({contentType:'application/javascript',body:`export class Rewarded{async pending(){return [{token:'backup-award',level:'coins:before-backup'}]}async ack(){}async cancel(){}async request(){throw Error('No ad needed')}}`}));await open(page,{...fresh(),current:2});await expect(page.locator('#coins')).toHaveText('80');expect((await saved(page)).wallet!.receipts).toEqual(['backup-award']);
});

test('rapid reward clicks keep one request active and the game blocked until it settles',async({page})=>{
 const s={...fresh(),current:2};s.wallet!.hints=0;await page.route('**/src/platform/rewarded.ts',r=>r.fulfill({contentType:'application/javascript',body:`export class Rewarded{async pending(){return []}async ack(){}async cancel(){}request(level){window.requests42=(window.requests42||0)+1;return new Promise(r=>window.finish42=()=>r({status:'rewarded',receipt:{token:'one-reward',level}}))}}`}));await open(page,s);await hint48(page);await coinButton(page).evaluate((b:HTMLButtonElement)=>{b.click();b.click();});expect(await page.evaluate(()=>(window as any).requests42)).toBe(1);await expect(page.locator('body')).toHaveAttribute('data-game-paused','true');await page.evaluate(()=>(window as any).finish42());await expect(page.getByRole('heading',{name:'3 подсказки хода',exact:true})).toBeVisible();expect((await saved(page)).wallet!.receipts).toEqual(['one-reward']);
});

test('earned coins retry a failed game save without requesting a second advertisement',async({page})=>{
 const s={...fresh(),current:2};s.wallet!.hints=0;await page.route('**/src/platform/rewarded.ts',r=>r.fulfill({contentType:'application/javascript',body:`export class Rewarded{async pending(){return []}async ack(){}async cancel(){}async request(level){window.calls42=(window.calls42||0)+1;const set=Storage.prototype.setItem;window.restore42=()=>Storage.prototype.setItem=set;Storage.prototype.setItem=function(k,v){if(k.startsWith('water-sort-v1'))throw Error('Full');return set.call(this,k,v)};return {status:'rewarded',receipt:{token:'save-retry-coins',level}}}}`}));await open(page,s);await hint48(page);await coinButton(page).click();await expect(page.locator('.dialog-body')).toContainText('ожидает сохранения');expect((await saved(page)).wallet!.coins).toBe(0);await page.evaluate(()=>(window as any).restore42());await page.getByRole('button',{name:'Сохранить награду',exact:true}).click();await expect(page.getByRole('heading',{name:'3 подсказки хода',exact:true})).toBeVisible();expect(await page.evaluate(()=>(window as any).calls42)).toBe(1);expect((await saved(page)).wallet!.receipts).toEqual(['save-retry-coins']);
});

test('a pending receipt query never blocks Next; late receipts use the new level and all reach ack',async({page})=>{
 let s=fresh();for(const m of levels[0].witness)s=moved(s,m);
 await page.route('**/src/platform/rewarded.ts',r=>r.fulfill({contentType:'application/javascript',body:`export class Rewarded{pending(){return new Promise(resolve=>window.deliver61=()=>resolve(['a','b'].map(token=>({token,level:'coins:'+token}))))}ack(t){(window.acks61??=[]).push(t);return new Promise(()=>{})}}`}));
 await open(page,settleEconomy(s));await expect(page.locator('#continue')).toBeHidden();await expect(page.locator('#level-title')).toHaveText('Уровень 2');
 await page.evaluate(()=>(window as any).deliver61());await expect(page.locator('#coins')).toHaveText('190');await expect(page.locator('#wallet')).toBeEnabled();
 expect(await page.evaluate(()=>(window as any).acks61)).toEqual(['a','b']);expect((await saved(page)).current).toBe(campaign[1]);
});

test('hanging ack allows a 60 coin purchase; restart and redelivery keep the remaining 50',async({page})=>{
 const s=fresh();s.current=2;s.wallet!.coins=30;s.wallet!.hints=0;
 await page.route('**/src/platform/rewarded.ts',r=>r.fulfill({contentType:'application/javascript',body:`export class Rewarded{async pending(){return [{token:'a',level:'coins:a'}]}ack(){return new Promise(()=>{})}}`}));
 await open(page,s);await expect(page.locator('#coins')).toHaveText('110');await hint48(page);await page.getByRole('button',{name:'Купить за 60 монет',exact:true}).click();
 await page.reload();await expect(page.locator('#home-coins')).toHaveText('50');expect((await saved(page)).wallet!.receipts).toEqual(['a']);
});

for(const viewport of [{width:320,height:568},{width:390,height:844}])test('shared slot stays below map, field and pause '+viewport.width,async({page})=>{
 await page.setViewportSize(viewport);await page.route('**/src/platform/ads.ts',r=>r.fulfill({contentType:'application/javascript',body:`export class Ads{native=true;prepare(){}banner(v){window.wants61=v}}`}));
 await page.goto('/');const slot=page.locator('#banner-slot');const initial=await slot.boundingBox();expect(initial!.height).toBe(60);
 for(const [open,area] of [['#home-levels','dialog'],['dialog .dialog-close','#home-play'],['#home-play','nav.boosters'],['#settings','dialog']]){
  await page.locator(open).click();const box=await page.locator(area).boundingBox();expect(box!.y+box!.height).toBeLessThanOrEqual(initial!.y+1);expect(await slot.boundingBox()).toEqual(initial);expect(await page.evaluate(()=>(window as any).wants61)).toBe(true);
 }
});

test('unrecognized native entitlement stays pending without starving a later valid coin receipt',async({page})=>{
 await page.route('**/src/platform/rewarded.ts',r=>r.fulfill({contentType:'application/javascript',body:`export class Rewarded{async pending(){return [{token:'future',level:'tube:water-999@1:1'},{token:'coins',level:'coins:ordinary'}]}async ack(t){(window.ackAudit??=[]).push(t)}}`}));
 await open(page,fresh());await expect(page.locator('#coins')).toHaveText('80');expect(await page.evaluate(()=>(window as any).ackAudit)).toEqual(['coins']);
});

test('a late earned event reconciles a closed offer once and retries only a rejected ack',async({page})=>{
 await page.route('**/src/platform/rewarded.ts',route=>route.fulfill({contentType:'application/javascript',body:`export class Rewarded{
  pending(){return new Promise(()=>{})}
  observe(fn){window.emit61=fn}
  async request(level){window.receipt61={token:'late-reward',level};return {status:'closed'}}
  async ack(token){
   const save=JSON.parse(localStorage.getItem('water-sort-v1'));
   (window.acks61??=[]).push([token,save.wallet.coins]);
   if(window.acks61.length===1)throw Error('Temporary native error');
   return new Promise(()=>{});
  }
 }`}));
 await open(page,fresh());await page.locator('#wallet').click();await coinButton(page).click();
 await expect(page.locator('.dialog-body')).toContainText('не завершён');
 const earn=()=>page.evaluate(()=>{const w=window as any;w.emit61(w.receipt61);w.emit61(w.receipt61);});
 await earn();await expect(page.locator('.shop-balance strong')).toHaveText('80');
 await expect(page.locator('.dialog-body')).toContainText('+80 монет начислено');
 await expect(page.locator('.coin-offer-after')).toHaveCount(0);
 await expect(page.locator('.dialog-actions button')).toHaveText(['Готово']);
 await page.locator('.dialog-close').click();await expect(page.locator('body')).toHaveAttribute('data-game-paused','false');
 await expect.poll(()=>page.evaluate(()=>(window as any).acks61)).toEqual([['late-reward',80],['late-reward',80]]);
 await earn();expect((await saved(page)).wallet).toMatchObject({coins:80,receipts:['late-reward']});
 await expect(page.locator('dialog')).toBeHidden();expect(await page.evaluate(()=>(window as any).acks61.length)).toBe(2);
});

test('a premature cancel remains usable if rewarded show returns without any SDK callback',async({page})=>{
 await page.route('**/src/platform/rewarded.ts',r=>r.fulfill({contentType:'application/javascript',body:`export class Rewarded{
  async pending(){return []}
  request(){window.requests61=(window.requests61||0)+1;return new Promise(r=>window.release61=r)}
  async cancel(){}
  async reconcile(){if(window.canReturn61)window.release61({status:'closed'})}
 }`}));
 await open(page,fresh());await page.locator('#wallet').click();await coinButton(page).click();
 const cancel=page.getByRole('button',{name:'Отменить',exact:true});await cancel.click();
 await expect(cancel).toBeEnabled();await page.evaluate(()=>(window as any).canReturn61=true);await cancel.click();
 await expect(page.locator('.dialog-body')).toContainText('Монеты не начислены');
 await expect(page.locator('.dialog-actions button')).toHaveText(['Готово']);
 await expect(page.locator('.shop-balance strong')).toHaveText('0');
 await page.locator('.dialog-close').click();await expect(page.locator('body')).toHaveAttribute('data-game-paused','false');
 expect(await page.evaluate(()=>(window as any).requests61)).toBe(1);expect((await saved(page)).wallet!.coins).toBe(0);
});
