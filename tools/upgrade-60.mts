// Run against the previous and current packaged WebViews, or their web bundles at one origin.
// The only access to localStorage is read-only. Build the fixture through game controls.
import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,expect,type Browser,type Page} from '@playwright/test';
import {layout} from '../src/game/geometry';
import {campaign} from '../src/core/campaign';
import {levels as current,levelByKey} from '../src/core/session';
// Play the baseline APK using its own second puzzle, archived in 0.65.
import type {Save} from '../src/core/session';
const [mode,oldPath,newPath,evidence,expectedCode='60']=process.argv.slice(2);
const levels=[current[0],expectedCode==='66'?current[1]:levelByKey('water-002@1')!,current[2]];
assert(['web','android'].includes(mode)&&oldPath&&newPath&&evidence,'upgrade-60.mts web|android baseline candidate report.json');
let page!:Page; // Assigned by the web/new-page or native target-selection step before play.
const saved=():Promise<Save>=>page.evaluate(()=>JSON.parse(localStorage.getItem('water-sort-v1')!));
const key=(n:number)=>levels[n].id+'@'+levels[n].version;
async function play(){page.setDefaultTimeout(15000);await page.locator('#home-play').click();await expect(page.locator('#home')).toBeHidden();}
async function ready(){await expect(page.locator('body')).not.toHaveClass(/pouring/);await expect(page.locator('#undo')).toBeVisible();}
async function pour(n:number,step:number){
 const m=levels[n].witness[step],b=page.locator('#board canvas'),s=await saved();
 const box=await b.boundingBox();assert(box);const ps=layout(box.width,box.height,s.attempts[key(n)].board.length);
 for(const i of [m.from,m.to])await b.click({position:{x:ps[i].x,y:ps[i].y+ps[i].h/2}});
 await expect.poll(async()=>(await saved()).attempts[key(n)].history.length).toBe(step+1);
 await expect(page.locator('body')).not.toHaveClass(/pouring/);
}
async function run(upgrade:()=>Promise<void>,reopen:()=>Promise<void>){
 page.setDefaultTimeout(15000);console.log('Playing the previous version');
 await page.locator('#home-settings').click();await page.getByLabel('Быстрое переливание').check();
 await page.getByRole('button',{name:'Лёд',exact:true}).click();await page.locator('.dialog-close').click();await play();
 for(const n of [0,1]){
  console.log('Playing stage',n+1);
  for(let j=0;j<levels[n].witness.length;j++)await pour(n,j);
  await page.locator('#continue').click();await expect(page.locator('#level-title')).toHaveText('Уровень '+(n+2));
 }
 await page.locator('#extra-tube').click();await expect(page.locator('#extra-tube')).toBeEnabled();await ready();
 await pour(2,0);const before=await saved();assert.equal(before.current,2);assert.equal(before.wallet!.tubes,2);
 assert(before.wallet!.coins>0&&Object.keys(before.best!).length===2);assert(before.settings.fast&&before.settings.theme==='ice');
 console.log('Fixture saved; updating in place');await upgrade();await play();const resumed=await saved();
 // Migration can be persisted immediately, or at the first committed move.
 assert([before.campaignVersion,3].includes(resumed.campaignVersion));
 assert.deepEqual({...resumed,campaignVersion:before.campaignVersion},before,'upgrade changed the old game before the first move');
 await page.locator('#undo').click();await ready();assert.deepEqual((await saved()).attempts[key(2)].board,[...levels[2].initial,[]]);
 for(let j=0;j<levels[2].witness.length;j++)await pour(2,j);
 await expect(page.locator('#continue')).toBeVisible();const win=await saved();
 assert.equal(win.campaignVersion,3);assert(win.completed.includes(levels[2].id));assert(win.wallet!.coins>before.wallet!.coins);assert.equal(win.wallet!.tubes,2);
 await reopen();await expect(page.locator('#home-play')).toHaveText('Играть · уровень 4');
 assert.deepEqual(await saved(),win);
 await play();await expect(page.locator('#level-title')).toHaveText('Уровень 4');
 const next=await saved();assert.equal(next.current,campaign[3]);
 for(const [k,a] of Object.entries(win.attempts))assert.deepEqual(next.attempts[k],a);
 assert.deepEqual(next.wallet,win.wallet);assert.deepEqual(next.completed,win.completed);assert.deepEqual(next.best,win.best);
 return {played:[1,2,3],before:{stage:3,moves:1,coins:before.wallet!.coins,tubes:2,best:Object.keys(before.best!).length,theme:'ice',fast:true},after:{coins:win.wallet!.coins,tubes:win.wallet!.tubes,campaignVersion:win.campaignVersion},undo:true,reload:true,resumeStage:4};
}
// The newest preview upgrade runs on an isolated emulator with the network
// disabled before starting the candidate. Exercise the real Java bridge and
// the SDK-unavailable path. Never click an ad or use production inventory.
async function offlineNext(){
 const {preparedProof}=await import('../tests/fixtures/currentProof');
 for(const stage of [4,5]){
  const index=campaign[stage-1],path=preparedProof.find(p=>p.level===index&&!p.extra)!.path;
  await expect(page.locator('#level-title')).toHaveText('Уровень '+stage);
  for(const m of path){
   await expect(page.locator('#hint')).toBeEnabled();
   const revision=(await saved()).revision;
   for(const i of [m.from,m.to])await page.locator('.accessible-field button').nth(i).evaluate((b:HTMLButtonElement)=>b.click());
   await expect.poll(async()=>(await saved()).revision).toBeGreaterThan(revision);
  }
  await expect(page.locator('#continue')).toBeVisible();
  const before=await saved();assert(!before.wallet!.adAttemptAfter);
  await page.locator('#continue').click();
  await expect(page.locator('#level-title')).toHaveText('Уровень '+(stage+1));
  const next=await saved();assert.equal(next.current,campaign[stage]);
  assert.equal(next.wallet!.coins,before.wallet!.coins);assert(!next.wallet!.adAfter);
  assert.equal(!!next.wallet!.adAttemptAfter,stage===5);
 }
 await expect(page.locator('#hint')).toBeEnabled();
 return {firstRequest:5,opened:6,unchangedBalance:true};
}
if(mode==='web'){
 let dir=resolve(oldPath);const mime:Record<string,string>={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.webp':'image/webp','.woff2':'font/woff2','.png':'image/png','.wav':'audio/wav'};
 const server=createServer(async(req,res)=>{try{const path=new URL(req.url!,'http://localhost').pathname,file=resolve(dir,'.'+(path==='/'?'/index.html':path));assert(file.startsWith(dir+sep));const bytes=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream','Cache-Control':'no-store'});res.end(bytes);}catch{res.writeHead(404);res.end();}});
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const addr=server.address();assert(addr&&typeof addr==='object');
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});try{page=await browser.newPage({viewport:{width:390,height:844}});await page.goto('http://127.0.0.1:'+addr.port);
  const result=await run(async()=>{dir=resolve(newPath);await page.reload();},async()=>{await page.reload();});await writeFile(evidence,JSON.stringify({mode,...result},null,2));
 }finally{await browser.close();server.closeAllConnections();server.close();}
}else{
 const pkg='com.danilah.waterywatersort.preview3',adb=(...args:string[])=>execFileSync('adb',args,{encoding:'utf8',timeout:60000}).trim();
 if(expectedCode==="66")assert(adb("get-serialno").startsWith("emulator-"),"The offline test requires a disposable emulator");
 assert(!adb('shell','pm','list','packages',pkg).includes('package:'+pkg),'Use a fresh emulator; existing data will not be touched');
 adb('install',oldPath);const meta=()=>adb('shell','dumpsys','package',pkg);
 const installed=(s:string)=>s.match(/firstInstallTime=(.+)/)?.[1],uid=(s:string)=>s.match(/(?:userId|appId)=(\d+)/)?.[1];
 const baseline=meta(),from=Number(baseline.match(/versionCode=(\d+)\b/)?.[1]);
 assert([60,64,65,66].includes(from)&&from===Number(expectedCode)&&installed(baseline)&&uid(baseline));
 // Keep a single forward scoped to the current process. The Playwright Android
 // device monitor also opens ADB transports to every WebView in the guest.
 let connection:Browser|undefined,port:string|undefined;
 async function disconnect(){
  await connection?.close().catch(()=>{});connection=undefined;
  if(port){try{adb('forward','--remove','tcp:'+port);}catch{/* Diagnostics preserve the primary failure. */}port=undefined;}
 }
 async function launch(){adb('shell','am','start','-W','-n',pkg+'/com.danilah.waterywatersort.MainActivity');
  // A native accessibility dump can be empty while a WebView is animating. Wait
  // for the game origin in the application's debugger target list *without*
  // attaching a session to it. Still require the real home and playable controls below.
  const pid=Number(adb('shell','pidof','-s',pkg));assert(pid>0,'Game activity must own a live process');
  // Keep startup independent of the debugger as in the signed-device smoke.
  // Verify the app is still running on this guest before attaching to it.
  await new Promise(resolve=>setTimeout(resolve,6000));
  assert.equal(Number(adb('shell','pidof','-s',pkg)),pid,'Game process restarted during startup');
  console.log('Attaching to WebView PID',pid);
  port=adb('forward','tcp:0','localabstract:webview_devtools_remote_'+pid);
   await expect.poll(async()=>{
    try {
     const response=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(3000)});
     const list=await response.json() as {url:string;type:string}[];
     return list.some(t=>t.type==='page'&&/^https?:\/\/localhost(?:[:/]|$)/.test(t.url));
    } catch {return false;}
   },{timeout:60000,message:'Wait for a real game document in the app process'}).toBe(true);
  // Android WebView does not expose Browser.setDownloadBehavior. Preserve the guest defaults.
  connection=await chromium.connectOverCDP('ws://127.0.0.1:'+port+'/devtools/browser',{noDefaults:true,timeout:30000});
  const ctx=connection.contexts()[0];assert(ctx,'Missing WebView context');
  // Select only the local Capacitor game. The SDK can also create a page.
  let targets:string[]=[];
  try{await expect.poll(async()=>{
   const pages=ctx.pages().filter(p=>!p.isClosed());targets=pages.map(p=>p.url().split(/[?#]/)[0]);
   for(const p of pages)if(/^https?:\/\/localhost(?:[:/]|$)/.test(p.url())&&await p.locator('#home-settings').count()){
    page=p;return true;
   }return false;
  },{timeout:45000,message:'Find the Capacitor game among native WebView targets'}).toBe(true);
  }catch(e){console.error('WebView targets:',targets);throw e;}
  page.on('pageerror',e=>console.error('Game script error:',e.message.slice(0,250)));
  await expect(page.locator('body')).not.toHaveAttribute('data-booting','',{timeout:45000});
  await expect(page.locator('#home-settings')).toBeVisible({timeout:30000});
  console.log('Game ready:',new URL(page.url()).origin,'pid',pid,'engine',await page.evaluate(()=>navigator.userAgent));
  console.log('Canvas 2D:',await page.evaluate(()=>!!document.querySelector<HTMLCanvasElement>('#board canvas')?.getContext('2d')));}
 async function stop(){
  // WebView queues localStorage writes. Model leaving the game before an
  // update. A force-stop in the very same frame can kill the old version before a save
  // reaches disk, which is not an upgrade failure. Never inject or edit data.
  adb('shell','input','keyevent','KEYCODE_HOME');
  await new Promise(resolve=>setTimeout(resolve,6000));
  await disconnect();adb('shell','am','force-stop',pkg);
  await expect.poll(()=>adb('shell','ps','-A').split('\n').some(line=>line.trim().endsWith(' '+pkg)),{timeout:10000}).toBe(false);
 }
 try{
  await launch();
  const result=await run(async()=>{
   // A cold relaunch must reproduce the exact in-memory state before
   // installing anything. Keep the independent post-install assertion in run().
   const checkpoint=await saved();
   await stop();await launch();
   assert.deepEqual(await saved(),checkpoint,'Baseline did not persist the last move before the upgrade');
   console.log('Cold baseline state verified, revision',checkpoint.revision);
   await stop();adb('install','-r',newPath);
   const candidate=meta();assert(/versionCode=67\b/.test(candidate));
   assert.equal(installed(candidate),installed(baseline));assert.equal(uid(candidate),uid(baseline));
   if(from===66){
    adb('shell','cmd','connectivity','airplane-mode','enable');
    adb('shell','svc','wifi','disable');
    assert.equal(adb('shell','settings','get','global','airplane_mode_on'),'1');
   }
   await launch();
  },async()=>{await stop();await launch();});
  let offline;
  if(from===66){
   await expect.poll(()=>page.evaluate(()=>navigator.onLine)).toBe(false);
   const transition=await offlineNext();
   const prefs=adb('shell','run-as',pkg,'cat','shared_prefs/water-ads.xml');
   assert(/name="attempt" value="[1-9]\d{12}"/.test(prefs),'Java must have recorded the ad attempt');
   offline={...transition,nativeAttempt:true};
  }
  await writeFile(evidence,JSON.stringify({mode,offline,package:pkg,from,to:67,sameInstall:true,baselineColdReload:true,...result},null,2));
 }catch(e){
  const diagnostics:Record<string,unknown>={};
  try{diagnostics.webview=adb('shell','dumpsys','webviewupdate').split('\n').find(x=>x.includes('Current WebView package'))?.trim();}catch{}
  try{diagnostics.current=await page?.evaluate(()=>({origin:location.origin,ready:document.readyState,title:document.title,boot:document.body?.hasAttribute('data-booting'),home:!!document.querySelector('#home-settings')}));}catch{}
  await writeFile('upgrade-diagnostics.json',JSON.stringify(diagnostics,null,2));throw e;
 }finally{await disconnect();}
}
