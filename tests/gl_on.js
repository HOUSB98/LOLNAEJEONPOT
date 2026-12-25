// WebGL 연출이 필요한 기기에서 실제로 켜지는지(2026-12-25): 아이폰처럼 코어 수가 작게 나와 '자동' 가벼운 모드가 된 기기도 로그인·팀 구성·가챠 모두 WebGL ·
// 준비가 오래 걸려도 기다림 · 예전에 끊긴 기록은 새 버전에서 무시 · 직접 켠 가벼운 모드·움직임 줄이기는 존중하고 '화려한 연출 켜기'로 바로 켬
const { chromium } = require('playwright'); const { makeSeed, client, device, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }; const H = (t) => require('crypto').createHash('sha256').update('naejeon:' + t).digest('hex');
const phone = ([lite, slow]) => { if (lite) localStorage.setItem('naejeon:lite', lite); else localStorage.removeItem('naejeon:lite'); localStorage.setItem('naejeon:gcslow', String(Date.now())); localStorage.setItem('naejeon:gcslow2', '20200101a|' + Date.now());
  window.NP_GCMAX = window.NP_LGMAX = 1e9; window.NP_GLMIN = 0; Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 4 });
  for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) { const g = C.prototype.getParameter; C.prototype.getParameter = function (x) { return x === 37446 ? 'Apple GPU' : g.call(this, x); }; }
  if (slow) { const g = WebGL2RenderingContext.prototype.getProgramParameter, t0 = {}; WebGL2RenderingContext.prototype.getProgramParameter = function (p, x) { if (x === 37297) { t0.v ??= performance.now(); if (performance.now() - t0.v < 2500) return false; } return g.call(this, p, x); }; } };
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); const seed = await makeSeed(b), P1 = seed.players[0].id, h = H(`gacha:${P1}:2468`);
  seed.gacha = [{ id: P1, pid: P1, pinHash: h, starter: 'Ahri', used: { champ: 0, skin: 0 }, bought: { champ: 20, skin: 0 }, shards: 0, champs: {}, skins: {}, log: [] }]; const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const lite = (P) => P.evaluate(() => document.body.classList.contains('lite'));
  const gacha = async (n, a) => { const P = await client(b, be, 'WORK', n); await P.addInitScript(phone, a); await P.setViewportSize({ width: 390, height: 780 }); await open(P, 'rank', 800); await P.evaluate(([i, x]) => import('/js/gacha.js').then((g) => g.gmeSet(i, x)), [P1, h]); await open(P, 'gacha', 1200);
    await P.evaluate(async () => { const { S, refresh } = await import('/js/core.js'); S.champs = [{ id: 'Ahri', name: '아리', key: '103' }]; S.champBy = { 아리: S.champs[0] }; refresh(); }); return P; };
  const draw = async (P) => { await P.waitForSelector('[data-a=gcDraw][data-k=champ]:not([disabled])'); await P.click('[data-a=gcDraw][data-k=champ]'); await P.waitForSelector('#gx', { timeout: 9000 }); await P.waitForTimeout(300); return P.evaluate(() => document.querySelector('#gx').classList.contains('gl') && !!document.querySelector('.gx-cv')); };
  const A = await gacha('A', ['', false]); const la = await lite(A); ok(await draw(A) && la, '가챠: 자동 가벼운 모드(코어 4개)인 기기 · 예전 버전에서 끊긴 기록이 있어도 WebGL');
  const S = await gacha('S', ['', true]); ok(await draw(S), '가챠: 준비가 2.5초 걸리는 기기도 기다렸다가 WebGL');
  const T = await client(b, be, 'WORK', 'T'); await T.addInitScript(phone, ['', false]); await open(T, 'today', 1500); ok(await lite(T) && await T.evaluate(async () => { const m = await import('/js/mtgl.js'); return !!(await m.glWarm()); }) && await T.evaluate(() => import('/js/core.js').then((c) => c.glWhy() === '')), '팀 구성: 자동 가벼운 모드여도 WebGL 준비됨');
  const L = await client(b, be, 'WORK', 'L', { ctx: await device(b, be, 'WORK', 'L', { login: true, viewport: { width: 390, height: 780 } }) }); await L.addInitScript(phone, ['', false]); await L.goto('https://site.test/?k=test'); ok(await L.waitForSelector('#np-login.gl', { timeout: 15000 }).then(() => true, () => false), '로그인: 자동 가벼운 모드 기기도 WebGL');
  const M = await gacha('M', ['1', false]); ok(await M.$('[data-a=gcFx]') && await M.evaluate(() => import('/js/core.js').then((c) => c.glWhy() === 'lite')), '가벼운 모드를 직접 켠 기기: 간단한 연출 + 켜기 버튼 안내');
  await M.click('[data-a=gcFx]', { timeout: 3000 }); await M.waitForTimeout(400); ok(!(await M.$('[data-a=gcFx]')) && !(await lite(M)) && await draw(M), "'화려한 연출 켜기'를 누르면 바로 WebGL");
  // PC방: 윈도우 '애니메이션 효과' 끔(움직임 줄이기) + 저장된 것 없음 → 로그인·가챠 WebGL. 가벼운 모드를 직접 켜면 줄임 · 휴대폰은 기기 설정 존중
  const win = () => Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36' });
  const pcb = async (n, w, lite, login) => { const P = await client(b, be, 'WORK', n, login ? { ctx: await device(b, be, 'WORK', n, { login: true, viewport: { width: 900, height: 700 } }) } : undefined); await P.emulateMedia({ reducedMotion: 'reduce' }); await P.addInitScript(phone, [lite, false]); if (w) await P.addInitScript(win); return P; };
  const W = await pcb('W', true, '', true); await W.goto('https://site.test/?k=test'); ok(await W.waitForSelector('#np-login.gl', { timeout: 15000 }).then(() => true, () => false), 'PC방(윈도우 애니메이션 끔): 로그인 WebGL');
  const G = await pcb('G', true, ''); await open(G, 'rank', 800); await G.evaluate(([i, x]) => import('/js/gacha.js').then((g) => g.gmeSet(i, x)), [P1, h]); await open(G, 'gacha', 1200); await G.evaluate(async () => { const { S, refresh } = await import('/js/core.js'); S.champs = [{ id: 'Ahri', name: '아리', key: '103' }]; S.champBy = { 아리: S.champs[0] }; refresh(); });
  ok(await draw(G) && !(await G.evaluate(() => NP_RM())), 'PC방: 버튼을 누르지 않아도 가챠 WebGL');
  const rm = async (n, w, l) => { const P = await pcb(n, w, l); await open(P, 'rank', 500); return P.evaluate(() => NP_RM()); }; ok(await rm('R1', true, '1') && await rm('R2', false, ''), '윈도우에서 가벼운 모드를 직접 켰거나 휴대폰이면 움직임 줄이기 그대로');
  const e = [A, S, T, L, M, W, G].flatMap((p) => p.errs); ok(!e.length, '페이지 오류 없음 ' + e.join(' | ')); await b.close();
})();
