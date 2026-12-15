const { chromium, devices } = require('playwright'); const { makeSeed, client, open, Backend, device } = require('./harness');
(async () => { const b = await chromium.launch(); const seed = await makeSeed(b);
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  for (const mob of [false, true]) {
  const M = mob ? await client(b, be, 'WORK', 'M', { ctx: await device(b, be, 'WORK', 'M', { ...devices['iPhone 13'], deviceScaleFactor: 1 }) }) : await client(b, be, 'WORK', 'A');
  const errs = []; M.on('pageerror', (e) => errs.push(e.message));
  await open(M, 'home', 2500);
  const r = await M.evaluate(() => ({ now: new Date().toString().slice(4, 21), body: document.body.className, deco: ['xsky', 'xlights', 'xfrost', 'xsnow'].filter((i) => document.getElementById(i)), nav: [...document.querySelectorAll('#nav a, #nav button')].map((a) => a.innerText.replace(/\s+/g, ' ')).filter((t) => /크리스마스|EVENT|새해/.test(t)), band: [...document.querySelectorAll('#main [class*=xv],#main [class*=xm],#main [class*=band],#main [class*=ny]')].map((e) => e.className.split(' ')[0] + ':' + e.innerText.replace(/\s+/g, ' ').slice(0, 40)).slice(0, 6), chat: document.querySelector('#chat')?.className }));
  console.log(mob ? 'M' : 'PC', JSON.stringify(r));
  await M.screenshot({ path: process.argv[2] + (mob ? 'm' : 'p') + '.png' });
  await M.evaluate(() => (location.hash = '#/xmas')); await M.waitForTimeout(1500);
  console.log('  xmas page:', (await M.evaluate(() => document.getElementById('main').innerText.replace(/\s+/g, ' ').slice(0, 200))), errs.join('|'));
  }
  await b.close(); })();
