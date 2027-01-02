/*
 * Run against the production build and an isolated old Chromium executable.
 * npm install --prefix /tmp/water-qa puppeteer-core@1.14.0
 * NODE_PATH=/tmp/water-qa/node_modules node tools/webview-smoke.cjs /path/to/chrome [dist] [screenshots]
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer-core');

async function run() {
  const [executablePath, dir = 'dist', output] = process.argv.slice(2);
  assert.ok(executablePath && fs.existsSync(path.join(dir, 'index.html')), 'Supply Chromium path and built game directory');
  if (output) fs.mkdirSync(output, {recursive:true});
  const {preview} = await import('vite');
  const server = await preview({configFile:false, build:{outDir:path.resolve(dir)}, preview:{host:'127.0.0.1',port:0}});
  const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/';
  let browser, page;
  const errors = [];
  async function shot(name) {
    if (output) await page.screenshot({path:path.join(output, name + '.png')});
  }
  try {
    browser = await puppeteer.launch({executablePath,args:['--disable-dev-shm-usage','--disable-background-networking','--disable-gpu','--disable-webgl',...(process.env.NO_SANDBOX ? ['--no-sandbox'] : [])]});
    page = await browser.newPage();
    page.on('pageerror', e => errors.push(e.message));
    // Exercise the exact pinned Android bridge separately, before navigating
    // to the game. This proves parsing and initialization, not a native RPC.
    await page.evaluate(() => {window.androidBridge = {postMessage() {}};});
    await page.addScriptTag({path:'node_modules/@capacitor/android/capacitor/src/main/assets/native-bridge.js'});
    assert.equal(await page.evaluate(() => typeof window.Capacitor.nativePromise),'function');
    await page.setViewport({width:360,height:640,isMobile:true,hasTouch:true,deviceScaleFactor:1});
    await page.evaluateOnNewDocument(() => {
      window.replies = [];
      window.Worker = class extends Worker {
        constructor(url, options) {
          super(url, options);
          this.addEventListener('error', e => window.replies.push('error ' + url + ' ' + e.message));
          this.addEventListener('message', () => window.replies.push(new URL(url, location.href).pathname.split('/').pop().split('.')[0]));
        }
      };
    });
    const wait = condition => page.waitForFunction(condition, {timeout:40000});
    const save = () => page.evaluate(() => JSON.parse(localStorage.getItem('water-sort-v1')));
    const tap = async selector => {
      const point = await page.$eval(selector, el => {
        const r = el.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
      });
      assert.ok(point[0] > 0 && point[0] < 360 && point[1] > 0 && point[1] < 640, selector + ' outside viewport');
      if (selector.startsWith('[data-tube')) await page.touchscreen.tap(...point);
      else await page.mouse.click(...point);
    };
    async function move(from, to, moves) {
      await tap('[data-tube="' + from + '"]');
      await wait('document.querySelector(\'[data-tube="' + from + '"]\').getAttribute("aria-pressed")==="true"');
      await tap('[data-tube="' + to + '"]');
      await wait('document.getElementById("moves").textContent==="Ходов: ' + moves + '" && !document.body.classList.contains("pouring")');
    }
    console.log(await browser.version());
    await page.goto(url, {timeout:60000});
    await wait(() => document.body.hasAttribute('data-app-ready'));
    assert.equal(await page.evaluate(() => document.documentElement.dataset.waterStartup), 'first_frame');
    assert.ok(await page.$eval('#home h1', title => title.offsetWidth >= parseFloat(getComputedStyle(title).fontSize) * 4), 'collapsed bold title');
    await shot('home');
    await tap('#home-play');
    await wait(() => !document.body.classList.contains('home') && !document.getElementById('hint').disabled);
    const key = 'water-001@1';
    await shot('board');
    await move(0, 2, 1);
    console.log('pour', await page.evaluate(() => window.replies));
    const file = fs.readdirSync(path.join(dir, 'assets')).find(name => name.startsWith('stall.worker-'));
    const status = await page.evaluate(file => new Promise((resolve, reject) => {
      const worker = new Worker('assets/' + file);
      const deadline = setTimeout(() => reject(Error('stall worker timeout')), 10000);
      worker.onmessage = event => {clearTimeout(deadline); worker.terminate(); resolve(event.data);};
      worker.onerror = e => reject(Error('stall worker error ' + e.message));
      const board = JSON.parse(localStorage.getItem('water-sort-v1')).attempts['water-001@1'].board;
      worker.postMessage({board});
    }), file);
    assert.equal(status,'FOUND');
    assert.deepEqual((await save()).attempts[key].board, [[0,0],[1,1,0,0],[1,1],[]]);
    console.log('stall probe', status);
    await tap('#undo');
    await wait(() => !document.body.classList.contains('pouring') && document.getElementById('undo').disabled);
    assert.deepEqual((await save()).attempts[key].board, [[0,0,1,1],[1,1,0,0],[],[]]);
    console.log('undo');
    await tap('#hint');
    await wait(() => window.replies.includes('solver') && document.getElementById('status').textContent.includes('стрелкой'));
    console.log('solver');
    await tap('[data-tube="2"]');
    await wait(() => document.getElementById('moves').textContent==='Ходов: 1' && !document.body.classList.contains('pouring'));
    await move(1, 0, 2);
    await move(1, 2, 3);
    await wait(() => !document.getElementById('continue').hidden);
    await shot('won');
    await tap('#continue');
    await wait(() => document.querySelector('#level-title strong').textContent === '2' && !document.getElementById('shuffle').disabled);
    const next = await save();
    assert.equal(next.current, 1);
    assert.equal(next.wallet.coins, 30);
    await tap('#shuffle');
    await wait(() => window.replies.includes('shuffle') && !document.querySelector('dialog[open]'));
    await wait(() => !document.querySelector('.mixing48, .shuffle-veil') && !document.getElementById('undo').disabled);
    const changed = await save();
    assert.equal(changed.wallet.shuffles, next.wallet.shuffles - 1);
    assert.notDeepEqual(changed.attempts['water-002@2'].board, next.attempts['water-002@2'].board);
    await page.reload();
    await wait(() => document.body.hasAttribute('data-app-ready'));
    await tap('#home-play');
    await wait(() => !document.body.classList.contains('home'));
    assert.deepEqual((await save()).attempts, changed.attempts);
    await shot('resumed');
    assert.deepEqual(errors, []);
    console.log('PASS: startup, touch pour, stall worker, undo, solver hint, win, next, shuffle worker, reload');
  } catch (error) {
    console.error(errors);
    if (page) {
      console.error(await page.evaluate(() => [document.documentElement.dataset.waterStartup, document.body.innerText, window.replies]));
      await shot('failure');
    }
    throw error;
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
