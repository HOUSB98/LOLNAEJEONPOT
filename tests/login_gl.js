// 로그인 화면 WebGL(2026-12-22, js/lggl.js): 풍경·유리 캔버스 · 이름 고르기·틀린 PIN 그대로 동작 · 맞는 PIN → 우주까지 올라가 홈, 캔버스 정리
// · 가벼운 모드는 하늘 없이 바로 들어감 · 느린 기기는 CSS 하늘로 바뀌고 그대로 들어갈 수 있음
const { chromium } = require('playwright'); const { makeSeed, client, device, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const H = (t) => require('crypto').createHash('sha256').update('naejeon:' + t).digest('hex');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); const seed = await makeSeed(b), P1 = seed.players[0].id;
  seed.gacha = [{ id: P1, pid: P1, pinHash: H(`gacha:${P1}:2468`), used: { champ: 0, skin: 0 }, bought: { champ: 0, skin: 0 }, shards: 0, champs: {}, skins: {}, log: [] }];
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const mk = async (n, lite, max) => { const P = await client(b, be, 'WORK', n, { ctx: await device(b, be, 'WORK', n, { login: true, viewport: { width: 900, height: 700 } }) }); await P.addInitScript(([l, m]) => { localStorage.setItem('naejeon:lite', l); window.NP_LGMAX = m; }, [lite, max]); await P.goto('https://site.test/?k=test'); await P.waitForSelector('#np-login .lg-names'); return P; };
  const st = (P) => P.evaluate(() => ({ gl: !!document.querySelector('#np-login.gl'), cv: document.querySelectorAll('.lg-cv').length }));
  const go = async (P, pin) => { await P.fill('#lg-p', pin); await P.click('#lg-go'); };
  const home = (P) => P.waitForFunction(() => !document.getElementById('np-login') && document.querySelector('#main .hm'), null, { timeout: 15000 });
  const A = await mk('A', '0', 1e9); await A.waitForSelector('#np-login.gl', { timeout: 8000 });
  ok((await st(A)).cv === 1, 'WebGL 풍경·유리 캔버스 1개');
  await A.click(`.lg-names [data-lg="${P1}"]`); ok(await A.evaluate(() => document.querySelectorAll('.lg-names .on').length === 1 && !document.getElementById('lg-go').disabled), '이름 누르기 그대로 동작');
  await go(A, '1111'); await A.waitForSelector('.lg-msg.on'); ok((await st(A)).gl, '틀린 PIN은 거절되고 창 유지');
  await go(A, '2468'); await A.waitForSelector('#np-login.go'); await A.waitForTimeout(1500); ok((await st(A)).cv === 1 && await A.evaluate(() => +getComputedStyle(document.querySelector('#np-login .lg-in')).opacity < 0.05), '맞는 PIN → 창이 흩어지고 상승 중');
  await home(A); ok(!(await st(A)).cv, '홈으로 들어오면 캔버스 정리');
  const L = await mk('L', '1', 1e9); await L.waitForTimeout(600); { const s = await st(L); ok(!s.cv && !s.gl && await L.evaluate(() => document.body.classList.contains('lite')), '가벼운 모드: WebGL 없음, 로그인 화면부터 적용'); }
  await L.click(`.lg-names [data-lg="${P1}"]`); const t0 = Date.now(); await go(L, '2468'); await home(L); ok(Date.now() - t0 < 2500, `가벼운 모드는 바로 들어감(${Date.now() - t0}ms)`);
  // 스크롤(2026-12-22: 유리가 글자보다 늦게 따라와 어긋나던 문제): 유리 캔버스는 창 안에서 같이 움직이고, 스크롤하는 동안 배경은 그리지 않음
  const M = await client(b, be, 'WORK', 'M', { ctx: await device(b, be, 'WORK', 'M', { login: true, viewport: { width: 390, height: 640 }, isMobile: true, hasTouch: true }) });
  await M.addInitScript(() => { localStorage.setItem('naejeon:lite', '0'); window.NP_LGMAX = 1e9; window.__n = 0; const d = WebGL2RenderingContext.prototype.drawArrays; WebGL2RenderingContext.prototype.drawArrays = function (...a) { window.__n++; return d.apply(this, a); }; });
  await M.goto('https://site.test/?k=test'); await M.waitForSelector('#np-login.gl'); await M.waitForTimeout(500);
  const sc = await M.evaluate(async () => {
    const x = document.querySelector('.lg-scr'), g = document.querySelector('.lg-card .lg-gv'), b = document.querySelector('.lg-names [data-lg]'), gap = () => b.getBoundingClientRect().top - g.getBoundingClientRect().top, g0 = gap(), size = [g.width, g.height].join(); let off = 0;
    const raf = () => new Promise((r) => requestAnimationFrame(r)); x.scrollTop = 4; await raf(); await raf(); const n0 = window.__n, t0 = performance.now(); let i = 0;
    while (performance.now() - t0 < 700) { x.scrollTop = 4 + ++i * 3; await raf(); off = Math.max(off, Math.abs(gap() - g0)); }
    const during = window.__n - n0; await new Promise((r) => setTimeout(r, 1900)); return { off, during, moved: x.scrollTop, after: window.__n - n0 - during, size: size + ' → ' + [g.width, g.height].join() };
  });
  ok(sc.moved > 20 && sc.off < 0.6 && sc.during <= 2 && sc.after > 0, '스크롤: 유리와 글자가 함께 움직이고 그동안 배경은 쉼 → 멈추면 다시 그림 ' + JSON.stringify(sc));
  { const cdp = await M.context().newCDPSession(M), t = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ x: 200, y }] : [] }); await M.evaluate(() => { document.querySelector('.lg-scr').scrollTop = 0; }); await M.waitForTimeout(1500);
    await t('touchStart', 500); await M.waitForTimeout(80); const a = await M.evaluate(() => window.__n); for (let i = 1; i <= 12; i++) { await t('touchMove', 500 - i * 12); await M.waitForTimeout(i === 6 ? 500 : 16); } const c = await M.evaluate(() => [window.__n, document.querySelector('.lg-scr').scrollTop]); await t('touchEnd');
    ok(c[0] === a && c[1] > 60, `손을 대고 있는 동안(멈칫해도) 아무것도 그리지 않음 (그리기 ${c[0] - a}회, 스크롤 ${Math.round(c[1])})`); }
  const S = await mk('S', '0', 1); await S.waitForFunction(() => !document.querySelector('.lg-cv') && document.querySelector('#np-login') && performance.now() > 1500, null, { timeout: 30000, polling: 300 }); { const s = await st(S); ok(!s.cv && !s.gl && await S.evaluate(() => !document.querySelector('.lg-gv') && document.getElementById('np-login').classList.contains('low')) && await S.evaluate(() => getComputedStyle(document.querySelector('.lg-world')).visibility === 'visible'), '느린 기기: 스스로 CSS 하늘로 바뀜'); }
  await S.click(`.lg-names [data-lg="${P1}"]`); await go(S, '2468'); await home(S); ok(true, '바뀐 뒤에도 그대로 들어감');
  const e = [A, L, S, M].flatMap((p) => p.errs); ok(!e.length, '페이지 오류 없음 ' + e.join(' | ')); await b.close();
})();
