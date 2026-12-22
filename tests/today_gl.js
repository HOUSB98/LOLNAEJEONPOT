// 단계 연출 WebGL(2026-12-22, js/mtgl.js): 네 단계 캔버스 · 색 바뀜 · 끝나면 정리 · 가벼운 모드/WebGL 없음/움직임 줄이기 대체 · 연출 중 화면 이동
const { chromium } = require('playwright'); const { makeSeed, client, open, Backend } = require('./harness');
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); const seed = await makeSeed(b);
  const all = (v) => ({ top: v, jg: v, mid: v, adc: v, sup: v });
  for (let i = 0; i < 10; i++) seed.players.push({ id: 'q' + i, name: '고정' + i, scores: all(10), mainLane: 'top' });
  for (const [id, v] of [['z1', 15], ['z2', 45], ['z3', 25]]) seed.players.push({ id, name: id, scores: all(v), mainLane: 'top' });
  const be = new Backend(); for (const [c, d] of Object.entries(seed)) be.seed(c, d);
  const mk = async (n, lite, init, opt) => { const P = await client(b, be, 'WORK', n); if (opt) await P.emulateMedia(opt); await P.addInitScript((l) => localStorage.setItem('naejeon:lite', l), lite); if (init) await P.addInitScript(init); await open(P, 'today', 1000); return P; };
  const set = (P, x) => P.evaluate(async (x) => { const { refresh } = await import('/js/core.js'); const m = await import('/js/today.js'); m.setDraftTeams([x, 'q1', 'q2', 'q3', 'q4'], ['q5', 'q6', 'q7', 'q8', 'q9'], 'min'); refresh(); }, x);
  const st = (P) => P.evaluate(() => ({ cv: [...document.querySelectorAll('body>canvas')].filter((c) => c.style.zIndex === '40').length, t: document.querySelector('.mtgl-t .mti-t b')?.textContent || '', css: document.querySelectorAll('.mt-cine').length, mt: document.getElementById('main').dataset.mt || '', inn: !!document.querySelector('.arena.mt-in') }));
  const A = await mk('A', '0', () => { window.NP_GLMIN = 0; }); // 시험 서버엔 그래픽카드가 없어 느리므로 'CSS로 바꾸기' 기준을 끔
  for (const [k, x, t] of [['even', 'q0', '均衡'], ['close', 'z1', '接戰'], ['lead', 'z3', '優勢'], ['chal', 'z2', '挑戰']]) {
    await set(A, x); await A.waitForSelector('.mtgl-t.mt-' + k, { state: 'attached' }); const s = await st(A);
    ok(s.cv === 1 && s.t === t && !s.css && s.inn, `${k}: WebGL 캔버스 1개 · 한자 ${s.t} · CSS 연출은 안 겹침`);
    await A.waitForFunction((k) => document.getElementById('main').dataset.mt === k, k, { timeout: 4000 }); ok((await st(A)).cv === 1, `${k}: 연출 중에 팀 색이 바뀜`);
    if (k === 'even' || k === 'chal') { await A.waitForFunction(() => !document.querySelector('.arena.mt-in'), null, { timeout: 15000 }); const e = await st(A); ok(!e.cv && !e.t && e.mt === k, `${k}: 끝나면 캔버스·한자 남지 않음, 색은 유지`); } // 나머지는 연출 중에 다음 단계로(앞 연출이 정리되는지)
  }
  await A.evaluate(async () => { (await import('/js/today.js')).mtReplay?.(); }); await set(A, 'q0'); await A.waitForSelector('.mtgl-t', { state: 'attached' });
  await A.evaluate(() => { location.hash = '#/players'; }); await A.waitForTimeout(700); { const s = await st(A); ok(!s.cv && !s.t, '연출 중 다른 화면으로 옮기면 바로 정리'); }
  const [L, N, R] = await Promise.all([mk('L', '1'), mk('N', '0', () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t === 'webgl2' ? null : g.call(this, t, ...a); }; }), mk('R', '', null, { reducedMotion: 'reduce' })]);
  for (const [P, n] of [[L, '가벼운 모드'], [N, 'WebGL 없는 기기']]) { await set(P, 'z1'); await P.waitForSelector('.mt-cine', { state: 'attached', timeout: 4000 }); const s = await st(P); await P.waitForTimeout(1500); ok(!s.cv && s.css === 1 && (await st(P)).mt === 'close', `${n}: 지금까지의 CSS 연출`); }
  await set(R, 'z3'); await R.waitForTimeout(700); { const s = await st(R); ok(!s.cv && !s.css && s.mt === 'lead', '움직임 줄이기: 연출 없이 색만 ' + JSON.stringify(s)); }
  const errs = [A, L, N, R].flatMap((p) => p.errs); console.log('오류:', errs.join(' | ') || '없음'); ok(!errs.length, '페이지 오류 없음');
  await b.close();
})();
