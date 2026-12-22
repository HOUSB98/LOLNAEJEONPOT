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
  const S = await mk('S', '0', 1); await S.waitForFunction(() => !document.querySelector('.lg-cv') && document.querySelector('#np-login') && performance.now() > 1500, null, { timeout: 30000, polling: 300 }); { const s = await st(S); ok(!s.cv && !s.gl && await S.evaluate(() => getComputedStyle(document.querySelector('.lg-world')).visibility === 'visible'), '느린 기기: 스스로 CSS 하늘로 바뀜'); }
  await S.click(`.lg-names [data-lg="${P1}"]`); await go(S, '2468'); await home(S); ok(true, '바뀐 뒤에도 그대로 들어감');
  const e = [A, L, S].flatMap((p) => p.errs); ok(!e.length, '페이지 오류 없음 ' + e.join(' | ')); await b.close();
})();
