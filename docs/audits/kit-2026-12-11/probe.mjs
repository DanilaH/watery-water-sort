// From the game root after npm ci and npx playwright install chromium:
// node docs/audits/kit-2026-12-11/probe.mjs
// Creates isolated browser contexts; no SDK inventory, production data or accounts.
import {createRequire} from 'node:module';
const require=createRequire(process.cwd()+'/package.json');
const {chromium}=require('playwright');
const {createServer}=await import(require.resolve('vite'));
const srv=await createServer({server:{host:'127.0.0.1',port:4294,strictPort:true}});await srv.listen();const browser=await chromium.launch();try {
for(const mode of ['healthy','pending','ack']){
const page=await browser.newPage({viewport:{width:390,height:844}});
const body=`export class Rewarded{pending(){return ${mode==='pending'?'new Promise(r=>window.finishQuery=()=>r([]))':mode==='ack'?"Promise.resolve([{token:'qa-receipt',level:'coins:fixture'}])":"Promise.resolve([])"}}ack(){return new Promise(r=>window.finishAck=r)}}`;
await page.route('**/src/platform/rewarded.ts',r=>r.fulfill({contentType:'application/javascript',body}));await page.route('**/kit-setup',r=>r.fulfill({contentType:'text/html',body:'ok'}));await page.goto('http://127.0.0.1:4294/kit-setup');
await page.evaluate(async()=>{const {fresh,levels,moved}=await import('/src/core/session.ts');const {settleEconomy}=await import('/src/core/economy.ts');let s=fresh();for(const m of levels[0].witness)s=moved(s,m);s=settleEconomy(s);s.settings.sound=false;localStorage.setItem('water-sort-v1',JSON.stringify(s))});
await page.goto('http://127.0.0.1:4294');await page.locator('#home-play').click();await page.waitForTimeout(600);
const sample=()=>page.evaluate(()=>({stage:document.querySelector('#level-title').textContent,home:!document.querySelector('#home').hidden,paused:document.body.dataset.gamePaused,walletDisabled:document.querySelector('#wallet').disabled,bank:JSON.parse(localStorage.getItem('water-sort-v1')).wallet.coins}));
if(await page.locator('#continue').isVisible())await page.locator('#continue').click({timeout:2200});await page.waitForTimeout(550);console.log(mode,JSON.stringify(await sample()));
if(mode!=='healthy'){await page.evaluate(()=>{window.finishQuery?.();window.finishAck?.()});await page.waitForTimeout(600);if(await page.locator('#continue').isVisible())await page.locator('#continue').click();await page.waitForTimeout(550);console.log(mode+' resolved',JSON.stringify(await sample()))}await page.close();
}
}finally{await browser.close();await srv.close()}
