// 가챠 개봉 WebGL 연출(2026-12-22, js/gcgl.js): 터지기 전 화면은 등급과 상관없이 똑같음(결과가 새지 않음) · 실제 뽑기(꽝·챔피언) · 전설부터 암전 ·
// 스킨 그림을 받은 뒤에 카드가 드러남 · 닫으면 정리 · 다른 화면으로 가면 그래픽 메모리 비움 · 가벼운 모드·느린 기기·도중에 끊김 → 예전 CSS 연출로 결과까지
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
const H = (t) => require('crypto').createHash('sha256').update('naejeon:' + t).digest('hex');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); const seed = await makeSeed(b), P1 = seed.players[0].id, h = H(`gacha:${P1}:2468`);
  seed.gacha = [{ id: P1, pid: P1, pinHash: h, starter: 'Ahri', used: { champ: 0, skin: 0 }, bought: { champ: 20, skin: 0 }, shards: 0, champs: {}, skins: {}, log: [] }];
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  let delay = 0; const mk = async (n, lite, max, size) => {
    const P = await client(b, be, 'WORK', n); await P.addInitScript(([l, m]) => { localStorage.setItem('naejeon:lite', l); window.NP_GCMAX = m; }, [lite, max]); if (size) await P.setViewportSize(size);
    await P.ctx.route(/ddragon.*(splash|loading|centered)/, async (r) => { await new Promise((x) => setTimeout(x, delay)); r.fulfill({ status: 404, body: '' }).catch(() => {}); });
    await open(P, 'rank', 800); await P.evaluate(([i, x]) => import('/js/gacha.js').then((g) => g.gmeSet(i, x)), [P1, h]); await open(P, 'gacha', 1300);
    await P.evaluate(async () => { const { S } = await import('/js/core.js'); S.champs = [{ id: 'Ahri', name: '아리', key: '103' }, { id: 'Zed', name: '제드', key: '238' }]; S.champBy = Object.fromEntries(S.champs.map((c) => [c.name, c])); }); return P; };
  const miss = (v) => be.write('meta', 'settings', { gacha: { chMiss: v } }, true, 'Z');
  const play = (P, t, extra = {}) => P.evaluate(async ([t, x]) => { const m = await import('/js/gacha.js'); window.__p = 0; window.__t0 = performance.now(); window.__m = {}; m.play('skin', { t, n: '시험 스킨', sid: '1', c: 'Ahri', num: 1, ...x }, 0).then(() => { window.__p = 1; });
    const el = document.getElementById('gx'); new MutationObserver(() => { for (const c of el.classList) window.__m[c] ??= Math.round(performance.now() - window.__t0); }).observe(el, { attributes: true, attributeFilter: ['class'] }); }, [t, extra]);
  const st = (P) => P.evaluate(() => { const e = document.getElementById('gx'); return { on: !!e, cls: e?.className || '', cv: document.querySelectorAll('.gx-cv').length, op: e ? +getComputedStyle(e.querySelector('.gx-card')).opacity : 0, cap: e ? getComputedStyle(e.querySelector('.gx-cap')).display : '', btn: e ? !e.querySelector('.gx-x').hidden : false, txt: e?.querySelector('.gx-card').innerText.replace(/\s+/g, ' ') || '' }; });
  const btn = (P) => P.waitForSelector('.gx-x:not([hidden])', { timeout: 15000 });
  const close = async (P) => { await P.click('.gx-x'); await P.waitForFunction(() => !document.getElementById('gx'), null, { timeout: 4000 }); };

  const A = await mk('A', '0', 1e9, { width: 640, height: 560 });
  ok(await A.evaluate(() => import('/js/gcgl.js').then((m) => m.gcWarm())), '가챠 화면에 들어오면 미리 준비됨');
  // 1) 결과가 새지 않음: 터지기 전 같은 시각의 그림이 모든 등급에서 한 점도 다르지 않음
  const leak = await A.evaluate(async () => { const m = await import('/js/gcgl.js'), out = {}; const el = document.createElement('div'); el.className = 'gx in'; el.innerHTML = '<div class="gx-card"></div><div class="gx-banner"></div>'; document.body.appendChild(el);
    for (const at of [0.6, 1.95]) { const S = new Set(); for (const [t, lv] of [['miss', 0], ['common', 1], ['epic', 3], ['legendary', 4], ['transcendent', 6]]) { const g = m.gcGL(el, { t, k: 'skin', lv }); g.peek({ t: at, o: -1 }); const c = document.createElement('canvas'), cv = el.querySelector('.gx-cv'); c.width = cv.width; c.height = cv.height; const x = c.getContext('2d'); x.drawImage(cv, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let s = 7, lit = 0; for (let i = 0; i < d.length; i++) { s = (s * 31 + d[i]) | 0; if (d[i] > 60) lit++; } S.add(s + ':' + (lit > 2000)); g.stop(); } out[at] = [...S]; } el.remove(); return out; });
  ok(Object.values(leak).every((v) => v.length === 1 && /true/.test(v[0])), '터지기 전 그림: 꽝·일반·에픽·전설·초월이 완전히 같음 ' + JSON.stringify(leak));
  // 2) 실제 뽑기: 꽝 → 챔피언
  await miss(100); await A.waitForTimeout(700); await A.click('[data-a=gcDraw][data-k=champ]'); await A.waitForSelector('#gx.gl'); await A.waitForTimeout(900); let s = await st(A);
  ok(s.cv === 1 && s.cap === 'none' && !/open|miss|lv/.test(s.cls) && s.op === 0, '뽑기: 캔버스가 캡슐을 그림 · 카드와 등급은 아직 숨김');
  await btn(A); await A.waitForTimeout(500); s = await st(A); ok(/꽝/.test(s.txt) && s.op > 0.9, '꽝: 결과 카드와 확인 버튼'); await close(A); ok(!(await st(A)).cv, '닫으면 캔버스 정리');
  await miss(0); await A.waitForTimeout(900); const n0 = Object.keys(be.db.gacha[P1].champs).length; await A.click('[data-a=gcDraw][data-k=champ]'); await A.waitForSelector('#gx.gl'); await btn(A); await A.waitForTimeout(700); s = await st(A);
  ok(/챔피언/.test(s.txt) && /카드에 적용|획득|중복/.test(s.txt) && s.op === 1 && await A.evaluate(() => [...document.querySelectorAll('.gx-info>*')].every((e) => getComputedStyle(e).opacity === '1')) && Object.keys(be.db.gacha[P1].champs).length === n0 + 1, `챔피언: 이어서 또 뽑아도 됨 · 글자 모두 보임 (${s.txt})`);
  ok(await A.evaluate(() => { const r = document.querySelector('.gx-eq')?.getBoundingClientRect(); return !r || document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.gx-eq') != null; }), '캔버스가 카드 버튼 누르기를 막지 않음'); await close(A);
  // 3) 전설: 암전만큼 늦게 터짐 · 그림이 늦게 오면 받은 뒤에 드러남
  delay = 3600; await play(A, 'legendary', { num: 77 }); await btn(A); const m = await A.evaluate(() => window.__m); delay = 0;
  ok(m.open >= 2430 && m.show > m.open && m.melt >= 3550 && m.melt < 9000, `전설: 0.45초 암전 뒤 터짐 · 그림을 받은 뒤 드러남 ${JSON.stringify(m)}`); await close(A); ok(await A.evaluate(() => window.__p === 1), '닫으면 뽑기 끝');
  // 3-2) 부드럽게: 연출 중에는 뒤 화면을 그리지 않고, 긴 끊김이 와도 순서를 건너뛰지 않음(연출 시계)
  await play(A, 'epic'); await A.waitForTimeout(700); const cov = await A.evaluate(() => { const v = (s) => getComputedStyle(document.querySelector(s)).visibility; return [document.body.classList.contains('gx-cover'), v('#main'), v('#gx .gx-card')]; });
  ok(cov.join() === 'true,hidden,visible', '연출 중: 뒤 화면은 숨기고 연출만 그림');
  await A.evaluate(() => { const t = performance.now(); while (performance.now() - t < 1600); }); await A.waitForTimeout(60); ok(!/open/.test((await st(A)).cls), '1.6초 멈췄다 풀려도 모으기가 이어짐(터짐으로 건너뛰지 않음)');
  await btn(A); await close(A); ok(await A.evaluate(() => !document.body.classList.contains('gx-cover') && getComputedStyle(document.querySelector('#main')).visibility === 'visible'), '닫으면 뒤 화면이 돌아옴');
  // 4) 도중에 그래픽이 끊김 → CSS 연출로 이어져 결과까지
  await play(A, 'epic'); await A.waitForTimeout(1200); await A.evaluate(() => document.querySelector('.gx-cv').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()); await A.waitForTimeout(500); s = await st(A);
  ok(!s.cv && !/\bgl\b/.test(s.cls) && s.cap !== 'none', '도중에 끊기면 CSS 캡슐로'); await btn(A); await A.waitForTimeout(500); s = await st(A); ok(s.op > 0.9 && /시험 스킨/.test(s.txt) && await A.evaluate(() => !document.body.classList.contains('gx-cover')), '그래도 결과 카드가 나옴'); await close(A);
  // 5) 다시 준비 → 다른 화면으로 가면 비움
  ok(await A.evaluate(async () => { const g = await import('/js/gcgl.js'); await g.gcWarm(); let n = 0; const L = WebGL2RenderingContext.prototype.getExtension; WebGL2RenderingContext.prototype.getExtension = function (x) { if (/lose/.test(x)) n++; return L.call(this, x); }; location.hash = '#/rank'; await new Promise((r) => setTimeout(r, 600)); WebGL2RenderingContext.prototype.getExtension = L; return n === 1; }), '다른 화면으로 가면 그래픽 메모리 비움');
  // 6) 가벼운 모드 · 느린 기기: 예전 연출 그대로
  const [L, Z] = await Promise.all([mk('L', '1', 1e9), mk('Z', '0', 0.0001)]);
  for (const [P, t] of [[L, '가벼운 모드'], [Z, '느린 기기']]) { await P.evaluate(() => import('/js/gcgl.js').then((g) => g.gcWarm())); await play(P, 'legendary'); await P.waitForTimeout(500); const a = await st(P); await btn(P); await P.waitForTimeout(400); s = await st(P); ok(!a.cv && a.cap !== 'none' && s.op > 0.9 && /시험 스킨/.test(s.txt), `${t}: WebGL 없이 예전 연출로 결과까지`); await close(P); }
  const e = [A, L, Z].flatMap((p) => p.errs); ok(!e.length, '페이지 오류 없음 ' + e.join(' | ')); await b.close();
})();
